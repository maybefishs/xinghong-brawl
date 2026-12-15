"""Offline inference for the local integration harness. Never loads model code or contacts a network."""
import json
import os
import sys
import time

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", TOKENIZERS_PARALLELISM="false")
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

torch.set_num_threads(min(6, os.cpu_count() or 1))
device = "cuda" if torch.cuda.is_available() else "cpu"
options = dict(local_files_only=True, trust_remote_code=False)
path = sys.argv[1]
tokenizer = AutoTokenizer.from_pretrained(path, **options)
model = AutoModelForCausalLM.from_pretrained(path, use_safetensors=True,
    dtype=torch.float16 if device == "cuda" else torch.float32, **options).to(device).eval()
# Constrained decoding: one batched forward pass for three independent choices.
# Learn the set of legal counts from the same structured input the server validates.
tokenizer.padding_side = "left"
if tokenizer.pad_token is None:
    tokenizer.pad_token = tokenizer.eos_token


@torch.inference_mode()
def select(prompt, budget):
    assert type(budget) is int and 2 <= budget <= 6
    text = tokenizer.apply_chat_template([{"role": "user", "content": prompt}],
                                         tokenize=False, add_generation_prompt=True)
    choices = {"wood": list(range(1, budget)), "need": ["survey", "visit"], "event": ["market", "trail"]}
    prefixes = [text + '{"' + key + '":' + ('' if key == 'wood' else '"') for key in choices]
    batch = tokenizer(prefixes, padding=True, return_tensors="pt").to(device)
    scores = model(**batch, use_cache=False).logits[:, -1]
    out = {}
    for row, (key, values) in enumerate(choices.items()):
        # All candidates must be distinguishable by the next token.
        ids = [tokenizer.encode(str(x), add_special_tokens=False)[0] for x in values]
        if len(set(ids)) != len(values):
            raise ValueError("ambiguous token choices")
        out[key] = values[scores[row, ids].argmax().item()]
    return out, batch.attention_mask.sum().item()


# Prime tokenizer, driver and kernels without requesting a generated proposal.
with torch.inference_mode():
    tokenizer.apply_chat_template([{"role":"user","content":"warmup"}], tokenize=False)
    warm = torch.ones((3, 128), dtype=torch.long, device=device)
    model(warm, attention_mask=warm, use_cache=False)
    if device == "cuda":
        torch.cuda.synchronize()
print(json.dumps({"ready": device}), flush=True)
for line in sys.stdin:
    data = json.loads(line.lstrip("\ufeff"))
    start = time.monotonic()
    out, tokens = select(data["prompt"], data["budget"])
    print(json.dumps(dict(text=json.dumps(out), input=tokens, decisions=3,
        ms=round(1000*(time.monotonic()-start)))), flush=True)
