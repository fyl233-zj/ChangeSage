"""
ChangeSage — 激活码生成工具

用法：
  1. 修改下面的 SALT（保密，不要泄露）
  2. 修改 COUNT 改成你要生成的数量
  3. 运行：python gen_codes.py
  4. 输出：激活码列表（给用户）+ 哈希列表（放进插件）

算法：SHA256(激活码 + SALT + 机器ID)
"""

import hashlib
import secrets
import string

# ====== 配置（修改这里） ======
SALT = "ChangeSage_2026_SECRET_SALT_kX9mP2"  # 改成一个随机字符串，别泄露
COUNT = 20  # 生成多少个激活码
# ============================

def generate_codes(count=20, length=16):
    """生成随机激活码"""
    chars = string.ascii_uppercase + string.digits
    codes = []
    for _ in range(count):
        # 格式: CS-XXXX-XXXX-XXXX (CS = ChangeSage)
        parts = []
        for _ in range(3):
            part = ''.join(secrets.choice(chars) for _ in range(4))
            parts.append(part)
        codes.append("CS-" + "-".join(parts))
    return codes

def compute_hash(code, machine_id=""):
    """计算激活哈希"""
    raw = code.upper() + "|" + SALT + "|" + machine_id.upper()
    return hashlib.sha256(raw.encode()).hexdigest()[:16]

codes = generate_codes(COUNT)

print("=" * 55)
print("  激活码（发给用户，每个只能用一次）")
print("=" * 55)
for i, code in enumerate(codes, 1):
    h = compute_hash(code)
    print(f"  {i:3d}. {code}")

print()
print("=" * 55)
print("  哈希列表（复制下面这段，放进 popup.js）")
print("=" * 55)
print("var ACTIVATION_HASHES = [")
hashes = [compute_hash(c) for c in codes]
for h in hashes:
    print(f'  "{h}",')
print("];")

print()
print(f"✅ 已生成 {COUNT} 个激活码")
print(f"⚠️  保存好激活码列表，不要泄露 SALT")
