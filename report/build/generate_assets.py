"""Generate report figures and metrics from the trained model and dataset.

Outputs:
  report/figures/*.png
  report/build/metrics.json
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import joblib
import matplotlib
import numpy as np
import pandas as pd

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch
from sklearn.metrics import (
    accuracy_score,
    auc,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import StratifiedGroupKFold, cross_val_predict

ROOT = Path(__file__).resolve().parents[2]
ML = ROOT / "ml" / "log-classifier"
FIG = ROOT / "report" / "figures"
FIG.mkdir(parents=True, exist_ok=True)

sys.path.insert(0, str(ML / "src"))
from train import build_pipeline, template_signature  # noqa: E402

# ---------------------------------------------------------------------------
# Plot theme
# ---------------------------------------------------------------------------
plt.rcParams.update(
    {
        "font.family": "serif",
        "font.serif": ["Times New Roman", "DejaVu Serif"],
        "font.size": 10,
        "axes.titlesize": 11,
        "axes.labelsize": 10,
        "axes.edgecolor": "#3A3A3A",
        "axes.linewidth": 0.8,
        "axes.grid": False,
        "figure.dpi": 300,
        "savefig.dpi": 300,
        "savefig.bbox": "tight",
        "savefig.pad_inches": 0.05,
    }
)

NAVY = "#1F3864"
BLUE = "#2E75B6"
LIGHT = "#DCE6F1"
PALE = "#F2F5FA"
GRAY = "#6E6E6E"
RED = "#B02418"
GREEN = "#4F7A28"


def save(fig, name):
    path = FIG / name
    fig.savefig(path)
    plt.close(fig)
    print("wrote", path.name)


# ---------------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------------
model = joblib.load(ML / "models" / "error_classifier.joblib")
test = pd.read_csv(ML / "data" / "processed" / "test.csv")
train = pd.read_csv(ML / "data" / "processed" / "train.csv")
full = pd.read_csv(ROOT / "dataset" / "ml" / "processed" / "error_classification.csv")

y_test = test["label"]
proba = model.predict_proba(test["message"])
classes = list(model.classes_)
err_idx = classes.index("ERROR")
p_err = proba[:, err_idx]
y_pred = model.predict(test["message"])

metrics = {
    "n_train": int(len(train)),
    "n_test": int(len(test)),
    "n_total": int(len(full)),
    "accuracy": float(accuracy_score(y_test, y_pred)),
    "precision_error": float(precision_score(y_test, y_pred, pos_label="ERROR")),
    "recall_error": float(recall_score(y_test, y_pred, pos_label="ERROR")),
    "f1_error": float(f1_score(y_test, y_pred, pos_label="ERROR")),
    "precision_non": float(precision_score(y_test, y_pred, pos_label="NON_ERROR")),
    "recall_non": float(recall_score(y_test, y_pred, pos_label="NON_ERROR")),
    "f1_non": float(f1_score(y_test, y_pred, pos_label="NON_ERROR")),
    "macro_f1": float(f1_score(y_test, y_pred, average="macro")),
    "roc_auc": float(roc_auc_score((y_test == "ERROR").astype(int), p_err)),
}
metrics["confusion"] = confusion_matrix(
    y_test, y_pred, labels=["NON_ERROR", "ERROR"]
).tolist()

prec, rec, _ = precision_recall_curve((y_test == "ERROR").astype(int), p_err)
metrics["average_precision"] = float(auc(rec, prec))

# Group-aware CV (honest estimate) recomputed for the report
groups = full["message"].map(template_signature).to_numpy()
cv = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=42)
group_pred = cross_val_predict(
    build_pipeline(), full["message"], full["label"], cv=cv, groups=groups, n_jobs=1
)
metrics["group_cv_accuracy"] = float(accuracy_score(full["label"], group_pred))
metrics["group_cv_macro_f1"] = float(f1_score(full["label"], group_pred, average="macro"))
metrics["group_cv_precision_error"] = float(
    precision_score(full["label"], group_pred, pos_label="ERROR")
)
metrics["group_cv_recall_error"] = float(
    recall_score(full["label"], group_pred, pos_label="ERROR")
)
metrics["group_cv_f1_error"] = float(f1_score(full["label"], group_pred, pos_label="ERROR"))
metrics["group_cv_confusion"] = confusion_matrix(
    full["label"], group_pred, labels=["NON_ERROR", "ERROR"]
).tolist()

# Misclassified examples for the error-analysis section
fp = test[(y_test == "NON_ERROR") & (y_pred == "ERROR")]["message"].tolist()
fn = test[(y_test == "ERROR") & (y_pred == "NON_ERROR")]["message"].tolist()
metrics["false_positives"] = fp
metrics["false_negatives"] = fn

# Threshold sweep
sweep = []
for t in np.arange(0.05, 0.96, 0.05):
    pred = np.where(p_err >= t, "ERROR", "NON_ERROR")
    sweep.append(
        {
            "threshold": round(float(t), 2),
            "accuracy": float(accuracy_score(y_test, pred)),
            "f1_error": float(f1_score(y_test, pred, pos_label="ERROR")),
        }
    )
metrics["threshold_sweep"] = sweep

(ROOT / "report" / "build" / "metrics.json").write_text(
    json.dumps(metrics, indent=2), encoding="utf-8"
)
print(json.dumps({k: v for k, v in metrics.items() if not isinstance(v, list)}, indent=2))
print("FP:", len(fp), "FN:", len(fn))

# ---------------------------------------------------------------------------
# Figure: confusion matrix
# ---------------------------------------------------------------------------
cm = np.array(metrics["confusion"])
fig, ax = plt.subplots(figsize=(4.6, 3.9))
im = ax.imshow(cm, cmap="Blues", vmin=0, vmax=cm.max() * 1.15)
labels = ["NON_ERROR", "ERROR"]
ax.set_xticks([0, 1], labels)
ax.set_yticks([0, 1], labels)
ax.set_xlabel("Predicted label")
ax.set_ylabel("Actual label")
for i in range(2):
    for j in range(2):
        value = cm[i, j]
        share = value / cm[i].sum() * 100
        ax.text(
            j,
            i,
            f"{value}\n({share:.1f}%)",
            ha="center",
            va="center",
            fontsize=12,
            color="white" if value > cm.max() * 0.55 else "#1F3864",
            fontweight="bold",
        )
ax.set_title("Held-out test set confusion matrix (n = 248)")
ax.set_xticks(np.arange(-0.5, 2, 1), minor=True)
ax.set_yticks(np.arange(-0.5, 2, 1), minor=True)
ax.grid(which="minor", color="white", linewidth=2)
ax.tick_params(which="minor", length=0)
save(fig, "fig_confusion_matrix.png")

# ---------------------------------------------------------------------------
# Figure: ROC and precision-recall curves
# ---------------------------------------------------------------------------
y_bin = (y_test == "ERROR").astype(int)
fpr, tpr, _ = roc_curve(y_bin, p_err)
fig, axes = plt.subplots(1, 2, figsize=(6.4, 2.9))
axes[0].plot(fpr, tpr, color=NAVY, linewidth=1.8, label=f"AUC = {metrics['roc_auc']:.3f}")
axes[0].plot([0, 1], [0, 1], linestyle="--", color=GRAY, linewidth=0.9)
axes[0].set_xlabel("False positive rate")
axes[0].set_ylabel("True positive rate")
axes[0].set_title("Receiver operating characteristic")
axes[0].legend(loc="lower right", frameon=False)

axes[1].plot(rec, prec, color=BLUE, linewidth=1.8, label=f"AP = {metrics['average_precision']:.3f}")
axes[1].set_xlabel("Recall")
axes[1].set_ylabel("Precision")
axes[1].set_title("Precision-recall curve")
axes[1].legend(loc="lower left", frameon=False)
for ax in axes:
    ax.set_xlim(0, 1)
    ax.set_ylim(0, 1.02)
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
fig.tight_layout()
save(fig, "fig_roc_pr.png")

# ---------------------------------------------------------------------------
# Figure: per-class metrics
# ---------------------------------------------------------------------------
metric_names = ["Precision", "Recall", "F1-score"]
error_vals = [metrics["precision_error"], metrics["recall_error"], metrics["f1_error"]]
non_vals = [metrics["precision_non"], metrics["recall_non"], metrics["f1_non"]]
x = np.arange(len(metric_names))
width = 0.36
fig, ax = plt.subplots(figsize=(5.8, 3.1))
b1 = ax.bar(x - width / 2, error_vals, width, color=NAVY, label="ERROR")
b2 = ax.bar(x + width / 2, non_vals, width, color="#8FB3D9", label="NON_ERROR")
for bars in (b1, b2):
    for bar in bars:
        ax.text(
            bar.get_x() + bar.get_width() / 2,
            bar.get_height() + 0.015,
            f"{bar.get_height() * 100:.1f}",
            ha="center",
            va="bottom",
            fontsize=8.5,
        )
ax.set_xticks(x, metric_names)
ax.set_ylim(0, 1.12)
ax.set_ylabel("Score")
ax.set_title("Per-class performance on the held-out test set")
ax.legend(frameon=False, ncol=2, loc="upper center", bbox_to_anchor=(0.5, 1.0))
ax.spines["top"].set_visible(False)
ax.spines["right"].set_visible(False)
fig.tight_layout()
save(fig, "fig_per_class_metrics.png")

# ---------------------------------------------------------------------------
# Figure: evaluation protocol comparison
# ---------------------------------------------------------------------------
configs = [
    "Baseline\n(105 rows, word\nTF-IDF only)",
    "Previous config\n(group-aware CV)",
    "Current model\n(group-aware CV)",
    "Current model\n(held-out split)",
]
values = [76.19, 82.70, metrics["group_cv_accuracy"] * 100, metrics["accuracy"] * 100]
colors = ["#BFBFBF", "#9DB7D5", BLUE, NAVY]
fig, ax = plt.subplots(figsize=(6.2, 3.2))
bars = ax.bar(configs, values, color=colors, width=0.62)
for bar, val in zip(bars, values):
    ax.text(
        bar.get_x() + bar.get_width() / 2,
        bar.get_height() + 1.2,
        f"{val:.2f}%",
        ha="center",
        va="bottom",
        fontsize=9.5,
        fontweight="bold",
        color="#222222",
    )
ax.set_ylim(60, 100)
ax.set_ylabel("Accuracy (%)")
ax.set_title("Effect of data curation and evaluation protocol")
ax.tick_params(axis="x", labelsize=8)
ax.spines["top"].set_visible(False)
ax.spines["right"].set_visible(False)
fig.tight_layout()
save(fig, "fig_cv_comparison.png")

# ---------------------------------------------------------------------------
# Figure: confidence distribution
# ---------------------------------------------------------------------------
correct = (y_pred == y_test).to_numpy()
conf = np.where(y_pred == "ERROR", p_err, 1 - p_err)
fig, ax = plt.subplots(figsize=(5.8, 3.0))
bins = np.linspace(0.5, 1.0, 21)
ax.hist(conf[correct], bins=bins, color=BLUE, alpha=0.85, label="Correct prediction")
ax.hist(conf[~correct], bins=bins, color=RED, alpha=0.85, label="Incorrect prediction")
ax.set_xlabel("Model confidence in the predicted class")
ax.set_ylabel("Number of messages")
ax.set_title("Confidence distribution on the held-out test set")
ax.legend(frameon=False)
ax.spines["top"].set_visible(False)
ax.spines["right"].set_visible(False)
fig.tight_layout()
save(fig, "fig_confidence.png")

# ---------------------------------------------------------------------------
# Figure: threshold sweep
# ---------------------------------------------------------------------------
ths = [s["threshold"] for s in sweep]
fig, ax = plt.subplots(figsize=(5.8, 3.0))
ax.plot(ths, [s["accuracy"] * 100 for s in sweep], marker="o", markersize=3, color=NAVY, label="Accuracy")
ax.plot(ths, [s["f1_error"] * 100 for s in sweep], marker="s", markersize=3, color=BLUE, label="ERROR F1")
ax.axvline(0.5, linestyle="--", color=GRAY, linewidth=1)
ax.text(0.51, 60.5, "default threshold", fontsize=8, color=GRAY)
ax.set_xlabel("Decision threshold for P(ERROR)")
ax.set_ylabel("Score (%)")
ax.set_title("Sensitivity of the decision threshold")
ax.set_ylim(55, 100)
ax.legend(frameon=False, loc="lower right")
ax.spines["top"].set_visible(False)
ax.spines["right"].set_visible(False)
fig.tight_layout()
save(fig, "fig_threshold.png")

# ---------------------------------------------------------------------------
# Diagram helpers
# ---------------------------------------------------------------------------
def rounded(ax, x, y, w, h, text, fc=LIGHT, ec=NAVY, fs=8.6, bold=False, tc="#14213D"):
    patch = FancyBboxPatch(
        (x, y),
        w,
        h,
        boxstyle="round,pad=0.012,rounding_size=0.02",
        linewidth=1.0,
        edgecolor=ec,
        facecolor=fc,
        zorder=2,
    )
    ax.add_patch(patch)
    ax.text(
        x + w / 2,
        y + h / 2,
        text,
        ha="center",
        va="center",
        fontsize=fs,
        color=tc,
        fontweight="bold" if bold else "normal",
        zorder=3,
        linespacing=1.25,
    )
    return patch


def arrow(ax, x1, y1, x2, y2, color=NAVY):
    ax.add_patch(
        FancyArrowPatch(
            (x1, y1),
            (x2, y2),
            arrowstyle="-|>",
            mutation_scale=11,
            linewidth=1.0,
            color=color,
            shrinkA=1,
            shrinkB=1,
            zorder=1,
        )
    )


# ---------------------------------------------------------------------------
# Figure: ML workflow
# ---------------------------------------------------------------------------
fig, ax = plt.subplots(figsize=(6.3, 6.4))
ax.set_xlim(0, 10)
ax.set_ylim(0, 11.6)
ax.axis("off")

rounded(ax, 0.5, 10.0, 9.0, 1.0, "Raw log message\n(e.g. \"redis connection failed\")", fc=PALE, fs=9)
arrow(ax, 5.0, 9.98, 5.0, 9.28)
rounded(ax, 0.5, 8.25, 9.0, 1.0, "Validation and normalisation\n(trim, reject empty, cap at 4096 characters)", fs=9)
arrow(ax, 5.0, 8.23, 5.0, 7.53)

# Feature union container
ax.add_patch(
    FancyBboxPatch(
        (0.35, 4.95),
        9.3,
        2.45,
        boxstyle="round,pad=0.012,rounding_size=0.02",
        linewidth=1.0,
        edgecolor=NAVY,
        facecolor="#F7F9FC",
        linestyle="--",
        zorder=1,
    )
)
ax.text(5.0, 7.16, "TF-IDF FeatureUnion", ha="center", va="center", fontsize=9.4, fontweight="bold", color=NAVY)
rounded(ax, 0.65, 5.95, 4.2, 0.95, "Word TF-IDF\nngram (1, 2), min_df = 1", fc=LIGHT, fs=8.4)
rounded(ax, 5.15, 5.95, 4.2, 0.95, "Character TF-IDF\nchar_wb (3, 5), min_df = 2", fc=LIGHT, fs=8.4)
rounded(ax, 0.65, 5.12, 8.7, 0.62, "Concatenated sparse vector: 10,135 features", fc="#EDF2F9", fs=8.4)
arrow(ax, 5.0, 6.93, 5.0, 6.93)
arrow(ax, 5.0, 4.93, 5.0, 4.23)

rounded(ax, 0.5, 3.2, 9.0, 1.0, "Logistic Regression\nC = 8.0, class_weight = balanced, solver = lbfgs", fs=9)
arrow(ax, 5.0, 3.18, 5.0, 2.48)
rounded(ax, 0.5, 1.45, 9.0, 1.0, "Decision rule\nP(ERROR) ≥ 0.5", fs=9)
arrow(ax, 5.0, 1.43, 5.0, 0.73)
rounded(ax, 0.5, 0.0, 9.0, 0.7, "JSON output: classification, isError, confidence", fc="#E2EFDA", ec=GREEN, fs=8.8)
save(fig, "fig_workflow.png")

# ---------------------------------------------------------------------------
# Figure: system architecture
# ---------------------------------------------------------------------------
fig, ax = plt.subplots(figsize=(6.4, 5.4))
ax.set_xlim(0, 12)
ax.set_ylim(0, 10)
ax.axis("off")

ax.text(6, 9.62, "Applications and services", ha="center", fontsize=8.4, color=GRAY)
rounded(ax, 0.6, 8.55, 3.3, 0.8, "Docker / REST API / SDK", fc=PALE, fs=8.2)
rounded(ax, 4.3, 8.55, 3.4, 0.8, "OpenTelemetry agents", fc=PALE, fs=8.2)
rounded(ax, 8.1, 8.55, 3.3, 0.8, "Cloud log exports", fc=PALE, fs=8.2)
for x in (2.25, 6.0, 9.75):
    arrow(ax, x, 8.53, x, 7.9)

rounded(ax, 0.6, 6.95, 10.8, 0.9, "Ingestion API (API key authentication, rate limiting, validation)", fs=8.6)
arrow(ax, 6.0, 6.93, 6.0, 6.33)
rounded(ax, 0.6, 5.45, 10.8, 0.85, "Normalisation to canonical event schema", fs=8.6)
arrow(ax, 6.0, 5.43, 6.0, 4.83)
rounded(ax, 2.2, 3.95, 7.6, 0.85, "Apache Kafka event stream (logs topic)", fc="#FFF2CC", ec="#8C6D1F", fs=8.6)
arrow(ax, 4.2, 3.93, 4.2, 3.33)
arrow(ax, 7.8, 3.93, 7.8, 3.33)

rounded(ax, 0.6, 2.35, 5.1, 0.95, "AI processing engine\nML log classifier (FastAPI)", fc="#E2EFDA", ec=GREEN, fs=8.4)
rounded(ax, 6.3, 2.35, 5.1, 0.95, "Correlation and RCA\nincidents, anomaly scores", fc=LIGHT, fs=8.4)
arrow(ax, 3.15, 2.33, 3.15, 1.73)
arrow(ax, 8.85, 2.33, 8.85, 1.73)

rounded(ax, 0.6, 0.75, 5.1, 0.95, "PostgreSQL\nlogs, incidents, metadata", fc=PALE, fs=8.2)
rounded(ax, 6.3, 0.75, 5.1, 0.95, "Alert engine + Redis cache", fc=PALE, fs=8.2)

# Side: dashboard
ax.add_patch(
    FancyBboxPatch(
        (0.6, 0.0),
        10.8,
        0.55,
        boxstyle="round,pad=0.01,rounding_size=0.02",
        facecolor=NAVY,
        edgecolor=NAVY,
        zorder=2,
    )
)
ax.text(6.0, 0.27, "Next.js dashboard: live logs, incidents, anomalies, analytics", ha="center", va="center", fontsize=8.4, color="white", zorder=3)
save(fig, "fig_architecture.png")

print("done")
