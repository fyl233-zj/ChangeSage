import difflib
from dataclasses import dataclass
from typing import List

@dataclass
class ChangeResult:
    has_changes: bool
    change_ratio: float
    added_lines: List[str]
    removed_lines: List[str]
    changed_sections: List[str]

def compare_texts(old_text: str, new_text: str) -> ChangeResult:
    if old_text == new_text:
        return ChangeResult(has_changes=False, change_ratio=0.0, added_lines=[], removed_lines=[], changed_sections=[])
    old_lines = _filtered_lines(old_text)
    new_lines = _filtered_lines(new_text)
    total = max(len(old_lines), len(new_lines), 1)
    added = [l for l in new_lines if l not in old_lines]
    removed = [l for l in old_lines if l not in new_lines]
    changed = []
    if abs(len(old_lines) - len(new_lines)) < len(old_lines) * 0.5:
        sm = difflib.SequenceMatcher(None, old_lines, new_lines)
        for tag, i1, i2, j1, j2 in sm.get_opcodes():
            if tag == "replace" and (i2 - i1) > 0 and (j2 - j1) > 0:
                changed.append(f"Line {i1}-{i2}: {old_lines[i1:i2]} -> {new_lines[j1:j2]}")
    changes = len(added) + len(removed) + len(changed)
    ratio = changes / total
    if ratio < 0.03:
        return ChangeResult(has_changes=False, change_ratio=ratio, added_lines=[], removed_lines=[], changed_sections=[])
    return ChangeResult(has_changes=True, change_ratio=ratio, added_lines=added[:20], removed_lines=removed[:20], changed_sections=changed[:10])

def _filtered_lines(text: str) -> List[str]:
    lines = []
    for line in text.split("\n"):
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.replace(".", "").replace(",", "").replace(" ", "").isdigit():
            continue
        if len(stripped) < 5:
            continue
        lines.append(stripped)
    return lines

