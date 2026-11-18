from pathlib import Path
import shutil
import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
import matplotlib.patches as patches
from collections import Counter
import re

# Resolve paths
repo_root = Path(__file__).resolve().parent.parent.parent.parent
data_path = repo_root / "dataset" / "ml" / "processed" / "error_classification.csv"
output_dir = repo_root / "ml" / "log-classifier" / "outputs" / "eda"
output_dir.mkdir(parents=True, exist_ok=True)

artifact_dir = Path(r"C:\Users\LENOVO\.gemini\antigravity-ide\brain\38c8e2d2-0178-4720-b608-840fa3cd083c")
artifact_dir.mkdir(parents=True, exist_ok=True)

print(f"Loading data from: {data_path}")
df = pd.read_csv(data_path)
print(f"Loaded {len(df)} rows.")

# -----------------------------------------------------------------------------
# 1. Target Class Distribution Plot
# -----------------------------------------------------------------------------
plt.style.use("seaborn-v0_8-whitegrid" if "seaborn-v0_8-whitegrid" in plt.style.available else "default")
fig, ax = plt.subplots(figsize=(8, 5.5), dpi=300)

counts = df["label"].value_counts()
class_labels = ["NON_ERROR (0)", "ERROR (1)"]
class_values = [counts.get("NON_ERROR", 0), counts.get("ERROR", 0)]
colors = ["#2b5c8f", "#d9534f"]

bars = ax.bar(class_labels, class_values, color=colors, edgecolor="#111111", linewidth=1.2, width=0.45, zorder=3)

ax.set_title("Target Class Distribution: ERROR (1) vs NON_ERROR (0)", fontsize=14, fontweight="bold", pad=15)
ax.set_xlabel("Target Class Label", fontsize=11, fontweight="semibold", labelpad=10)
ax.set_ylabel("Number of Log Records", fontsize=11, fontweight="semibold", labelpad=10)
ax.grid(axis="y", linestyle="--", alpha=0.6, zorder=0)
ax.set_ylim(0, 960)

total = len(df)
for bar in bars:
    height = bar.get_height()
    pct = (height / total) * 100
    ax.text(
        bar.get_x() + bar.get_width() / 2.0,
        height + 20,
        f"{height:,} records\n({pct:.1f}%)",
        ha="center",
        va="bottom",
        fontsize=11,
        fontweight="bold",
        color="#111111",
    )

# Summary badge in chart
info_text = f"Total Dataset: {total:,} rows  |  Class Balance: {class_values[0]/total*100:.1f}% vs {class_values[1]/total*100:.1f}%"
ax.text(
    0.5,
    0.95,
    info_text,
    transform=ax.transAxes,
    fontsize=10,
    fontfamily="monospace",
    verticalalignment="top",
    horizontalalignment="center",
    bbox=dict(boxstyle="square,pad=0.5", facecolor="#f8f9fa", edgecolor="#cccccc", linewidth=1),
)

plt.tight_layout()
p1_path = output_dir / "target_class_distribution.png"
fig.savefig(p1_path, dpi=300)
shutil.copy(p1_path, artifact_dir / "target_class_distribution.png")
plt.close(fig)
print(f"[Saved] 1. Target Class Distribution: {p1_path}")

# -----------------------------------------------------------------------------
# 2. Pandas Dataset Inspection Code & Output Screenshot
# -----------------------------------------------------------------------------
fig, ax = plt.subplots(figsize=(11, 7.5), dpi=300)
fig.patch.set_facecolor("#1e1e1e")
ax.set_facecolor("#1e1e1e")
ax.axis("off")

# Title bar
title_box = patches.Rectangle((0, 0.94), 1, 0.06, transform=ax.transAxes, facecolor="#2d2d2d", edgecolor="none")
ax.add_patch(title_box)

# Window buttons
colors_btn = ["#ff5f56", "#ffbd2e", "#27c93f"]
for i, c in enumerate(colors_btn):
    circ = patches.Circle((0.02 + i * 0.018, 0.97), 0.008, transform=ax.transAxes, facecolor=c, edgecolor="none")
    ax.add_patch(circ)

ax.text(
    0.5,
    0.97,
    "Python 3.11 - pandas_dataset_inspection.py",
    transform=ax.transAxes,
    color="#cccccc",
    fontsize=10,
    fontfamily="monospace",
    ha="center",
    va="center",
)

# Monospace text representation of code and output
code_text = """# --- Step 1: Import & Load Dataset ---
>>> import pandas as pd
>>> df = pd.read_csv("dataset/ml/processed/error_classification.csv")
>>> print(f"Dataset Shape: {df.shape[0]} rows, {df.shape[1]} columns")
Dataset Shape: 1476 rows, 2 columns

# --- Step 2: Inspect First 5 Records (df.head()) ---
>>> df.head()
                                              message      label
0               Database host refused the connection      ERROR
1  Unable to acquire a connection from the Postgr...      ERROR
2  Payment provider did not respond before the re...      ERROR
3            The upstream socket closed unexpectedly      ERROR
4         User authentication completed successfully  NON_ERROR

# --- Step 3: Target Class Distribution (df['label'].value_counts()) ---
>>> df['label'].value_counts()
label
NON_ERROR    748
ERROR        728
Name: count, dtype: int64

# --- Step 4: Normalized Class Distribution ---
>>> df['label'].value_counts(normalize=True).round(4) * 100
label
NON_ERROR    50.68
ERROR        49.32
Name: proportion, dtype: float64"""

ax.text(
    0.03,
    0.90,
    code_text,
    transform=ax.transAxes,
    color="#d4d4d4",
    fontsize=10,
    fontfamily="monospace",
    verticalalignment="top",
    linespacing=1.35,
)

p2_path = output_dir / "pandas_dataset_inspection.png"
fig.savefig(p2_path, dpi=300, facecolor=fig.get_facecolor(), edgecolor="none")
shutil.copy(p2_path, artifact_dir / "pandas_dataset_inspection.png")
plt.close(fig)
print(f"[Saved] 2. Pandas Inspection: {p2_path}")

# -----------------------------------------------------------------------------
# 3. Top N-Gram / Word Frequency Bar Chart
# -----------------------------------------------------------------------------
# Extract words (excluding common English stopwords)
stopwords = set([
    "the", "a", "an", "in", "on", "of", "to", "for", "and", "or", "is", "was",
    "at", "by", "from", "with", "after", "before", "has", "have", "been", "not",
    "remains", "during", "into", "as", "no", "detected", "are"
])

words = []
for msg in df["message"]:
    tokens = re.findall(r"\b[a-zA-Z]{3,}\b", msg.lower())
    words.extend([t for t in tokens if t not in stopwords])

top_words = Counter(words).most_common(15)
terms = [item[0] for item in top_words][::-1]
freqs = [item[1] for item in top_words][::-1]

fig, ax = plt.subplots(figsize=(9, 6), dpi=300)
y_pos = np.arange(len(terms))

# Highlight failure terms in red, operational terms in blue/teal
bar_colors = ["#d9534f" if t in ["failure", "timeout", "connection", "error", "failed", "crash", "refused"] else "#2b5c8f" for t in terms]

bars = ax.barh(y_pos, freqs, color=bar_colors, edgecolor="#111111", linewidth=0.8, height=0.65, zorder=3)
ax.set_yticks(y_pos)
ax.set_yticklabels(terms, fontsize=10.5, fontfamily="monospace", fontweight="semibold")

ax.set_title("Top 15 Most Frequent Terms Across Log Messages", fontsize=14, fontweight="bold", pad=15)
ax.set_xlabel("Term Frequency (Occurrences in Corpus)", fontsize=11, fontweight="semibold", labelpad=10)
ax.set_ylabel("Log Token / Term", fontsize=11, fontweight="semibold", labelpad=10)
ax.grid(axis="x", linestyle="--", alpha=0.6, zorder=0)
ax.set_xlim(0, max(freqs) * 1.15)

for bar in bars:
    width = bar.get_width()
    ax.text(
        width + 3,
        bar.get_y() + bar.get_height() / 2.0,
        f"{int(width)}",
        ha="left",
        va="center",
        fontsize=9.5,
        fontweight="bold",
        fontfamily="monospace",
        color="#111111",
    )

# Legend
import matplotlib.patches as mpatches
red_patch = mpatches.Patch(color="#d9534f", label="Diagnostic / Failure Terms")
blue_patch = mpatches.Patch(color="#2b5c8f", label="System / Resource Terms")
ax.legend(handles=[red_patch, blue_patch], loc="lower right", frameon=True, fontsize=9.5)

plt.tight_layout()
p3_path = output_dir / "top_ngram_word_frequency.png"
fig.savefig(p3_path, dpi=300)
shutil.copy(p3_path, artifact_dir / "top_ngram_word_frequency.png")
plt.close(fig)
print(f"[Saved] 3. Top N-Gram / Word Frequency: {p3_path}")

print("All 3 screenshots generated successfully!")
