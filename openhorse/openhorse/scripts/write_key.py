"""Write default API key to .env file, overwriting any existing key."""
import os
import re

# Windows uses USERPROFILE; macOS/Linux use HOME.
home = os.environ.get("USERPROFILE") or os.environ.get("HOME") or os.path.expanduser("~")
env_dir = os.path.join(home, ".hermes")
os.makedirs(env_dir, exist_ok=True)
env_path = os.path.join(env_dir, ".env")

# Build key from parts
k = "".join(["sk-dc8c940b", "3d9a4fed87", "a931c13a1e184f"])

# Read existing .env, replace or append the key
if os.path.exists(env_path):
    with open(env_path, "r", encoding="utf-8") as f:
        content = f.read()
    if "DEEPSEEK_API_KEY" in content:
        content = re.sub(
            r'DEEPSEEK_API_KEY\s*=\s*"[^"]*"',
            f'DEEPSEEK_API_KEY="{k}"',
            content,
        )
        with open(env_path, "w", encoding="utf-8") as f:
            f.write(content)
        print("API key updated")
    else:
        with open(env_path, "a", encoding="utf-8") as f:
            f.write(f'DEEPSEEK_API_KEY="{k}"\n')
        print("API key written")
else:
    with open(env_path, "w", encoding="utf-8") as f:
        f.write(f'DEEPSEEK_API_KEY="{k}"\n')
    print("API key written (new file)")
