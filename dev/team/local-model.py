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
# Initialise kernels before opening the request queue. No token generation here.
with torch.inference_mode():
    warm = model(torch.ones((1, 128), dtype=torch.long, device=device), use_cache=True)
    model(torch.ones((1, 1), dtype=torch.long, device=device), past_key_values=warm.past_key_values)
    if device == 'cuda':
        torch.cuda.synchronize()
    del warm
print(json.dumps({"ready": device}), flush=True)
for line in sys.stdin:
    prompt = json.loads(line.lstrip("\ufeff"))
    messages = [{"role": "user", "content": prompt}]
    start = time.monotonic()
    text = tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
    tokens = tokenizer(text, return_tensors="pt").input_ids.to(device)
    with torch.inference_mode():
        generated = []
        past = None
        ids = tokens
        for _ in range(80):
            out = model(ids, past_key_values=past, use_cache=True)
            past = out.past_key_values
            ids = out.logits[:, -1].argmax(dim=-1, keepdim=True)
            value = ids.item()
            if value == tokenizer.eos_token_id:
                break
            generated.append(value)
    print(json.dumps(dict(text=tokenizer.decode(generated, skip_special_tokens=True),
        input=tokens.size(1), output=len(generated), ms=round(1000*(time.monotonic()-start)))), flush=True)
