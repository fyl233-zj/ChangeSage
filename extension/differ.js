// ChangeSage — Text Diff Engine
// Ported from Python services/differ.py

function compareTexts(oldText, newText) {
  if (!oldText && !newText) return makeResult(false, 0, [], [], []);
  if (oldText === newText) return makeResult(false, 0, [], [], []);

  const oldLines = filteredLines(oldText || "");
  const newLines = filteredLines(newText || "");

  const added = newLines.filter(l => !oldLines.includes(l));
  const removed = oldLines.filter(l => !newLines.includes(l));

  // Find changed sections via LCS
  const changed = [];
  if (Math.abs(oldLines.length - newLines.length) < oldLines.length * 0.5) {
    const lcs = longestCommonSubsequence(oldLines, newLines);
    changed.push(...findReplacements(oldLines, newLines, lcs));
  }

  const total = Math.max(oldLines.length, newLines.length, 1);
  const changes = added.length + removed.length + changed.length;
  const ratio = changes / total;

  if (ratio < 0.03) {
    return makeResult(false, ratio, [], [], []);
  }

  return makeResult(true, ratio,
    added.slice(0, 20),
    removed.slice(0, 20),
    changed.slice(0, 10)
  );
}

function filteredLines(text) {
  return text.split("\n")
    .map(l => l.trim())
    .filter(l => {
      if (!l) return false;
      if (l.length < 5) return false;
      // Skip purely numeric lines (dates, counts, etc.)
      const stripped = l.replace(/[.,\s]/g, "");
      if (/^\d+$/.test(stripped)) return false;
      return true;
    });
}

function longestCommonSubsequence(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Backtrack to build LCS
  const lcs = [];
  let i = m, j = n;
  while (i > 0 && j > 0) {
    if (a[i - 1] === b[j - 1]) {
      lcs.unshift({ line: a[i - 1], oldIdx: i - 1, newIdx: j - 1 });
      i--; j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }
  return lcs;
}

function findReplacements(oldLines, newLines, lcs) {
  const replacements = [];
  const lcsSet = new Set(lcs.map(x => x.oldIdx));

  let i = 0;
  while (i < oldLines.length) {
    if (lcsSet.has(i)) { i++; continue; }

    // Find consecutive unmatched lines
    let j = i;
    while (j < oldLines.length && !lcsSet.has(j)) j++;

    if (j - i >= 1) {
      // Find corresponding new section
      const prevLcs = lcs.filter(x => x.oldIdx < i);
      const nextLcs = lcs.filter(x => x.oldIdx >= j);
      const newStart = prevLcs.length > 0 ? prevLcs[prevLcs.length - 1].newIdx + 1 : 0;
      const newEnd = nextLcs.length > 0 ? nextLcs[0].newIdx : newLines.length;

      const oldPart = oldLines.slice(i, j).join(" | ");
      const newPart = newLines.slice(newStart, newEnd).join(" | ");
      if (oldPart !== newPart) {
        replacements.push(`Line ${i + 1}-${j}: ${oldPart.substring(0, 80)} -> ${newPart.substring(0, 80)}`);
      }
    }
    i = j;
  }

  return replacements;
}

function makeResult(hasChanges, ratio, addedLines, removedLines, changedSections) {
  return { hasChanges, changeRatio: ratio, addedLines, removedLines, changedSections };
}
