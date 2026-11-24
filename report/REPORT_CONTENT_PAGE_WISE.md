# PROJECT REPORT CONTENT — PAGE BY PAGE

**How to use this file**

- Each `PAGE n` block is the text that goes on that page. Page breaks are suggestions; Word will reflow once you paste.
- Formatting required by the university: Times New Roman, body 12 pt, 1.5 line spacing, justified, 1-inch margins, A4, page number at bottom centre or right, spiral binding.
- Anything in `[SQUARE BRACKETS]` is a placeholder you must fill (names, roll numbers, guide details) or an instruction to insert a figure.
- Figures live in `report/figures/` (generated from the actual model and data), `ml/log-classifier/outputs/eda/` (exploratory charts) and `report/screenshots/` (your UI captures).
- Do **not** use `Screenshot (660).png` in the final report. It captures the known 503 defect in the classifier panel. Retake that screen after the internal-token fix.
- Caption every figure below it and every table above it, exactly as numbered here, so the text references stay valid.

---

## PAGE 1 — TITLE PAGE

PROJECT REPORT

On

**AI-POWERED OBSERVABILITY PLATFORM WITH MACHINE-LEARNING-BASED LOG CLASSIFICATION**

Submitted in partial fulfilment of the requirement for the Course

**Artificial Intelligence and Machine Learning (24CSE0316)**

of

**COMPUTER SCIENCE AND ENGINEERING**

**B.E. Batch-2024**

In

**June–December 2026**

Under the Guidance of

**[Name of the Project Guide]**
**[Designation of the Project Guide]**

Submitted By

**[Name of Student 1] — [Roll No.]**
**[Name of Student 2] — [Roll No.]**
**[Name of Student 3] — [Roll No.]**
**[Name of Student 4] — [Roll No.]**

**DEPARTMENT OF COMPUTER SCIENCE AND ENGINEERING**
**CHITKARA UNIVERSITY**
**PUNJAB**

---

## PAGE 2 — CERTIFICATE (Annexure C)

**CERTIFICATE**

This is to certify that the project entitled **“AI-Powered Observability Platform with Machine-Learning-Based Log Classification”** has been submitted for the Bachelor of Computer Science Engineering at Chitkara University, Punjab, during the academic semester June–December 2026, and is a bonafide piece of project work carried out by **[Names and Roll Numbers of the Students]** towards the partial fulfilment for the award of the course Artificial Intelligence and Machine Learning (24CSE0316) under the guidance and supervision of **[Project Guide Name]**.

<br><br><br>

Sign. of Project Guide: ______________________

**[Name of Project Guide]**
(Designation & Department)

---

## PAGE 3 — CANDIDATE'S DECLARATION (Annexure D)

**CANDIDATE’S DECLARATION**

We, **[Names and Roll Numbers of the Students]**, B.E.-2024 of Chitkara University, Punjab, hereby declare that the AIML Project Report entitled **“AI-Powered Observability Platform with Machine-Learning-Based Log Classification”** is an original work and the data provided in the study is authentic to the best of our knowledge. This report has not been submitted to any other institution or university for the award of any degree or diploma.

<br>

| Sign. of Student 1 | Sign. of Student 2 | Sign. of Student 3 |
|---|---|---|
| [Name] | [Name] | [Name] |
| Roll No. ______ | Roll No. ______ | Roll No. ______ |

| Sign. of Student 4 | | |
|---|---|---|
| [Name] | | |
| Roll No. ______ | | |

Place: **[City]**
Date: **[DD/MM/2026]**

---

## PAGE 4 — ACKNOWLEDGEMENT (Annexure E)

**ACKNOWLEDGEMENT**

It is our pleasure to be indebted to the people who directly or indirectly contributed to the development of this work and who influenced our thinking, behaviour and actions during the course of study.

We express our sincere gratitude to Chitkara University for providing us the opportunity to undertake the AIML project as part of the curriculum, and for the laboratory and computing facilities that made the implementation possible.

We are thankful to **[Project Guide Name]** for the support, cooperation and motivation provided throughout the project, and for the constant inspiration, presence and guidance that shaped both the technical direction and the documentation of this work.

We also extend our sincere appreciation to the faculty members of the Department of Computer Science and Engineering for their valuable suggestions and precious time, which helped us improve the quality of the project.

Finally, we would like to thank our parents for their moral support and our friends with whom we shared our day-to-day experience and received suggestions that improved the quality of our work.

<br>

**[Name of Student 1] — [Roll No.]**
**[Name of Student 2] — [Roll No.]**
**[Name of Student 3] — [Roll No.]**
**[Name of Student 4] — [Roll No.]**

---

## PAGE 5 — TABLE OF CONTENTS

**Table of Contents**

> Insert an automatic table of contents in Word (References → Table of Contents), or type the list below and fill page numbers after final pagination. Suggested entries:

1. Introduction
   1.1 Background
   1.2 Problem Statement
   1.3 Objectives of the Project
2. Software and Hardware Requirements
   2.1 Requirements Analysis and Feasibility
   2.2 Hardware Requirements
   2.3 Software Requirements
   2.4 Programming and Working Environment
3. Dataset Description and Preprocessing
   3.1 Dataset Source and Description
   3.2 Dataset Schema and Target Variable
   3.3 Data Cleaning and Preprocessing
   3.4 Class Distribution
   3.5 Exploratory Data Analysis
   3.6 Train–Test Partitioning
   3.7 Preprocessing Pipeline Summary
4. Methodology and Algorithm Implementation
   4.1 Proposed Methodology
   4.2 Selection of the AI/ML Algorithm
   4.3 Feature Engineering with TF-IDF
   4.4 Logistic Regression Classifier
   4.5 Evaluation Protocol
   4.6 System Architecture
   4.7 GUI Design
5. Code Implementation
   5.1 Project Structure
   5.2 Dataset Preparation
   5.3 Feature Extraction and Model Pipeline
   5.4 Model Training and Evaluation
   5.5 Model Serialisation
   5.6 Inference API
   5.7 Backend Integration
   5.8 Project Screenshots
6. Testing and Results
   6.1 Testing Strategy
   6.2 Performance Metrics
   6.3 Held-Out Test Results
   6.4 Cross-Validation Results
   6.5 Model Progression and Ablation
   6.6 Error Analysis
   6.7 Threshold and Confidence Analysis
   6.8 Observations
   6.9 Threats to Validity
7. Conclusion and Future Scope
   7.1 Conclusion
   7.2 Limitations
   7.3 Future Scope
8. Appendix and References
   8.1 References
   8.2 Appendix A — Complete Training Source Code
   8.3 Appendix B — Complete Inference Service Source Code
   8.4 Appendix C — Dataset Samples

---

## PAGE 6 — CHAPTER 1: INTRODUCTION

**1: INTRODUCTION**

**1.1 Background**

Modern software systems are rarely single programs running on a single machine. A typical production application is a collection of containerised microservices, background workers, message brokers and managed cloud services, each producing a continuous stream of operational telemetry. This telemetry is conventionally grouped into three pillars: logs, metrics and traces. Metrics summarise numeric behaviour over time, traces follow a request across service boundaries, and logs record discrete events in free-text form. Among the three, logs carry the richest semantic information, because an engineer can read a log line and understand what the system was attempting to do at that moment.

Observability is the discipline of inferring the internal state of a system from its external outputs. Site Reliability Engineering (SRE) practice treats observability as a prerequisite for meeting service-level objectives, yet the volume of log data has grown faster than the human capacity to read it. A moderately sized deployment can emit millions of log lines per hour, most of which are routine. The genuinely important lines, the ones that precede an outage, are a small minority hidden inside that volume.

The rise of machine learning for text has changed what is practical in this space. Techniques that were once confined to research, such as n-gram feature extraction and linear classifiers, are now cheap enough to run inline on every log line. The project applies these techniques to a concrete operational question: given only the text of a log message, can a model decide whether it describes a failure? Answering that question automatically is the first step towards incident detection, alerting and root-cause analysis that do not depend on an engineer watching a dashboard.

This report documents the design, implementation and evaluation of that classifier, and its integration into a broader observability platform.

---

## PAGE 7 — PROBLEM STATEMENT AND OBJECTIVES

**1.2 Problem Statement**

Operational logs are unstructured, inconsistent and noisy. The conventional way to identify failures is to inspect the severity field that the logging framework attaches to each record, for example `ERROR` or `FATAL`. In practice this field is unreliable. Different services use different conventions, libraries default to `INFO` even for failures, third-party components emit severity as part of the message text rather than the record, and some pipelines strip the field entirely. Simple keyword rules are equally brittle. A rule that flags the token “error” will fire on `Error rate returned to baseline` and `Failure count remains at zero`, both of which describe healthy systems, while missing terse failures such as `deadlock` that contain no keyword at all.

The problem addressed by this project is therefore stated as follows: given a single raw log message *m*, learn a function *f(m) → {ERROR, NON_ERROR}* that identifies operational failures from the semantics of the text alone, without using the log level, the service name, the timestamp or any other metadata. The function must favour recall on the `ERROR` class, because a missed failure is more costly than a false alarm, while keeping false positives low enough that engineers do not begin to ignore the output. It must also be cheap enough to execute on every incoming message and must expose a probability that downstream components can threshold.

A second, practical problem motivates the work. The platform that hosts this classifier already ingests, normalises and stores logs. Without a semantic filter, every downstream stage, including correlation, incident creation and alerting, operates on raw volume. The classifier therefore acts as the semantic gate of the pipeline.

**1.3 Objectives of the Project**

The objectives of the project are:

1. To construct a balanced, de-duplicated and documented dataset of log messages labelled as `ERROR` or `NON_ERROR`.
2. To perform data cleaning, validation and exploratory analysis that establish the quality and limitations of the dataset.
3. To engineer sparse text features that combine word-level and character-level TF-IDF representations.
4. To train and tune a Logistic Regression classifier using a leakage-aware evaluation protocol.
5. To evaluate the model with accuracy, precision, recall, F1-score, ROC-AUC, confusion matrices and group-aware cross-validation.
6. To package the model as an authenticated inference microservice and integrate it with the platform backend and dashboard.
7. To analyse the model’s errors honestly and document its limitations and future scope.

---

## PAGE 8 — CHAPTER 2: SOFTWARE AND HARDWARE REQUIREMENTS

**2: SOFTWARE AND HARDWARE REQUIREMENTS**

**2.1 Requirements Analysis and Feasibility**

The requirements were derived from the operational problem rather than from the availability of tools. The functional requirements are:

- **FR1 — Ingestion:** accept log messages from services through an authenticated HTTP interface.
- **FR2 — Normalisation:** trim whitespace, reject empty messages and enforce a maximum message length.
- **FR3 — Classification:** assign every accepted message to `ERROR` or `NON_ERROR`.
- **FR4 — Confidence:** return the probability associated with the predicted class.
- **FR5 — Health reporting:** expose a public health endpoint that reports model identity and version.
- **FR6 — Integration:** be callable by the platform backend and surfaced in the web dashboard.
- **FR7 — Internal authentication:** accept prediction requests only from the backend, using a shared internal token.

The non-functional requirements are: sub-second inference latency on commodity CPUs (NFR1); deterministic output for identical input (NFR2); fail-closed behaviour when the internal secret is missing (NFR3); reproducible training from a fixed random seed (NFR4); containerised deployment (NFR5); and modular code that separates data preparation, training, inference and integration (NFR6).

A feasibility study was carried out along four dimensions. *Technical feasibility* is high because the chosen model is a linear classifier over sparse features, which trains in seconds and infers in milliseconds without a GPU. *Economic feasibility* is high because every component is open source. *Operational feasibility* is high because the service is packaged with Docker and follows the same health-check pattern as the existing backend. *Schedule feasibility* was assessed over an eight-week period: dataset curation and exploratory analysis in weeks one and two, feature engineering and model selection in weeks three and four, evaluation and error analysis in weeks five and six, and integration, documentation and demonstration in weeks seven and eight. The principal constraint is dataset size, which is addressed through cross-validation and explicit discussion of generalisation in Chapter 6.

---

## PAGE 9 — HARDWARE AND SOFTWARE REQUIREMENTS

**2.2 Hardware Requirements**

**Table 2.1: Hardware requirements**

| Component | Minimum | Recommended |
|---|---|---|
| Processor | 4-core x86-64, 2.0 GHz | 8-core x86-64, 3.0 GHz |
| Memory | 8 GB RAM | 16 GB RAM |
| Storage | 20 GB free disk | 256 GB SSD |
| GPU | Not required | Not required |
| Network | Broadband connection for dependency installation | Broadband connection |
| Display | 1366 × 768 | 1920 × 1080 |

The training workload is deliberately CPU-only. The complete dataset occupies less than one megabyte, the serialised model is approximately 289 KB, and a full training run with cross-validation completes in under a minute on a modern laptop. Inference requires roughly 1 GB of container memory. No GPU is necessary at any stage, which keeps the solution deployable on ordinary student hardware and on small cloud instances.

**2.3 Software Requirements**

**Table 2.2: Software requirements**

| Software | Version used | Purpose |
|---|---|---|
| Windows 11 | 23H2 | Development operating system |
| Python | 3.13.7 | Model training and inference service |
| Node.js | 24.19.0 | Backend and frontend runtime |
| npm | 11.5.2 | Package management |
| Docker | 29.7.2 | Container runtime |
| Docker Compose | v2 | Multi-service orchestration |
| Supabase (managed PostgreSQL) | hosted | Persistent storage for logs and incidents |
| Redis | 7 | Caching and rate limiting |
| Apache Kafka | 3.9.0 | Event streaming between services |
| Git | 2.x | Version control |

All services are orchestrated with a single Docker Compose file. The machine-learning service, backend, Redis and Kafka run as containers on a shared bridge network; the database is a Supabase-managed PostgreSQL instance reached through the backend configuration. The frontend runs in development mode on the host during demonstrations and is built as a static bundle for deployment.

---

## PAGE 10 — PROGRAMMING AND WORKING ENVIRONMENT

**2.4 Programming and Working Environment**

**Table 2.3: Languages, libraries and tools**

| Category | Tool or library | Version | Role |
|---|---|---|---|
| Language | Python | 3.13.7 | Data preparation, training, inference |
| Language | TypeScript | 5.7 | Backend and frontend |
| ML library | scikit-learn | 1.9.1 | TF-IDF, Logistic Regression, metrics, cross-validation |
| Data library | pandas | 3.0.0 | Tabular data handling |
| Numerics | NumPy | 2.x | Array operations |
| Serialisation | joblib | 1.3+ | Persisting the fitted pipeline |
| API framework | FastAPI | 0.110+ | Inference microservice |
| ASGI server | Uvicorn | 0.28+ | Serving the inference API |
| Validation | Pydantic | 2.0+ | Request schema and constraints |
| Backend framework | NestJS | 11 | REST API, guards, configuration |
| Frontend framework | Next.js | 16.2.12 | Dashboard |
| UI library | React | 19.2.4 | Component model |
| Charts | Recharts | 3.10.1 | Dashboard visualisations |
| Styling | Tailwind CSS | 4 | Interface styling |
| Visualisation | Matplotlib | 3.11.1 | Report figures |
| Testing | unittest / Jest | built-in / 30 | Unit and integration tests |
| Logging | Pino | 10.3.1 | Structured backend logs |

The working environment consists of Visual Studio Code with the Python, ESLint and Docker extensions, a Python virtual environment for the machine-learning component, and npm workspaces for the two TypeScript applications. Source control is managed with Git, with feature branches for dataset curation, model development and integration. Configuration is supplied through environment files; secrets are never committed. The inference service is started with Uvicorn behind a container health check, and the backend is started with the NestJS CLI in development or as a compiled production image.

Reproducibility is enforced by three conventions: a fixed random seed of 42 for every split and cross-validation fold, pinned dependency ranges in `requirements.txt` and `package.json`, and a single serialised artefact that contains both the vectoriser and the classifier so that training and inference can never diverge in their text processing.

---

## PAGE 11 — CHAPTER 3: DATASET DESCRIPTION

**3: DATASET DESCRIPTION AND PREPROCESSING**

**3.1 Dataset Source and Description**

The dataset used in this project is a curated supervised benchmark of microservice log messages, stored at `dataset/ml/processed/error_classification.csv` and documented in `ml/DATASET.md`. It was assembled for this project rather than scraped from a production system. That choice is deliberate. Production logs are rarely labelled, contain personal and organisational information, and are dominated by routine messages, so a supervised classifier cannot be trained on them directly without an expensive annotation exercise.

The corpus was designed around the decision boundary that makes the problem interesting. It contains concise failure fragments such as `deadlock` and `connection refused`; realistic multi-word failure statements such as `Payment provider did not respond before the request deadline`; and adversarial benign messages that contain failure vocabulary, such as `Error rate returned to baseline`, `Failure count remains at zero` and `Rate limits were not exceeded during the sale`. The third group is essential. Without it, a model can achieve high accuracy by learning that the token “error” implies failure, which is precisely the behaviour that makes keyword rules fail in production.

The final dataset contains 1,236 records. Every record is a unique message, the two classes are exactly balanced, and there are no missing values, duplicate rows or conflicting labels. Section 3.3 describes how the corpus reached that state.

**3.2 Dataset Schema and Target Variable**

**Table 3.1: Dataset schema**

| Column | Type | Role | Description |
|---|---|---|---|
| `message` | string | Feature (*X*) | Raw log text supplied to the model |
| `label` | categorical | Target (*y*) | `ERROR` or `NON_ERROR` |

**Table 3.2: Representative records**

| Message | Label |
|---|---|
| `Database host refused the connection` | ERROR |
| `Unable to acquire a connection from the PostgreSQL pool` | ERROR |
| `Worker process terminated prematurely` | ERROR |
| `User authentication completed successfully` | NON_ERROR |
| `No errors detected during the health verification` | NON_ERROR |
| `Failure count remains at zero` | NON_ERROR |

`ERROR` denotes a runtime failure, exception, crash, timeout, unavailable dependency or rejected transaction. `NON_ERROR` denotes normal operation, a successful transaction, a state transition or a status observation, including negative assertions in which failure vocabulary appears in a benign context. The label is the only supervision available; no severity field, service name or timestamp is used as a feature, because those fields would leak the answer or would not exist for arbitrary third-party logs.

---

## PAGE 12 — DATA CLEANING AND PREPROCESSING

**3.3 Data Cleaning and Preprocessing**

Cleaning was performed by `ml/log-classifier/src/ce1_analysis.py`, which validates the corpus and writes the cleaned dataset and the stratified partitions. The script applies five rules: labels are trimmed and checked against the permitted set; empty or whitespace-only messages are rejected; exact duplicate messages are removed; messages assigned more than one label are treated as conflicts and removed; and all text is whitespace-normalised.

**Table 3.3: Cleaning actions relative to the earlier 1,476-row revision**

| Action | Count | Rationale |
|---|---|---|
| Exact duplicate rows removed | 549 | Duplicates over-weight a small number of templates and can place identical text on both sides of a split |
| Non-statement fragments removed | 2 | Entries such as `MySQL/database connectivity` are topics, not log statements |
| Labels corrected from ERROR to NON_ERROR | 6 | Benign or expected events: cache miss, idle timeout, user-cancelled query, administrator-killed query, user-aborted OAuth flow, deprecation warning |
| New curated examples added | 311 (181 ERROR, 130 NON_ERROR) | Covered Kafka, RabbitMQ, gRPC, DNS, TLS, disk exhaustion, Kubernetes lifecycle, serialisation faults, replication, Elasticsearch and third-party integrations |
| Final records | 1,236 | 618 ERROR, 618 NON_ERROR, one row per unique message |

The resulting dataset has zero missing values in both columns, zero exact duplicates, zero conflicting messages and 1,236 unique message texts. The mean message length is 37.26 characters, the median is 37, the minimum is 8 (`deadlock`) and the maximum is 74.

Two decisions deserve emphasis. First, duplicates were removed before the train–test split, not after, because de-duplicating afterwards would still leave near-identical templates on both sides. Second, six labels were corrected after manual review. A cache miss or an idle timeout is an expected event, not a failure, and leaving those rows labelled as errors would teach the model to confuse routine behaviour with faults. The cleaning log is retained in `ml/log-classifier/outputs/ce1_summary.txt` so that every count in this section can be traced to a script output.

---

## PAGE 13 — CLASS DISTRIBUTION

**3.4 Class Distribution**

**Table 3.4: Class distribution in the cleaned dataset**

| Class | Records | Share |
|---|---|---|
| ERROR | 618 | 50.00% |
| NON_ERROR | 618 | 50.00% |
| **Total** | **1,236** | **100%** |

The dataset is exactly balanced at the row level and at the unique-message level. This removes the class-prior problem that dominates real telemetry, where failures are typically below one percent of traffic, and it allows the evaluation to focus on semantic discrimination rather than on resampling. The classifier still uses `class_weight="balanced"` so that the decision boundary remains stable if the class ratio of a future revision drifts, but no synthetic oversampling, undersampling or threshold calibration is required for the current corpus.

**[INSERT FIGURE 3.1 HERE — `ml/log-classifier/outputs/eda/01_label_distribution.png`]**

**Figure 3.1: Class balance in the curated dataset (618 ERROR, 618 NON_ERROR).**

The balance has an important consequence for interpretation. Accuracy is a meaningful headline metric here because a trivial majority-class classifier would score exactly 50 percent. In a production corpus with one percent failures, the same accuracy figure would be misleading and recall on the minority class would matter far more. Chapter 6 therefore reports per-class precision, recall and F1 in addition to accuracy, and Chapter 7 discusses how the evaluation would change on production data.

A second consequence concerns label quality. Because the corpus is balanced by construction, any systematic mislabelling in one class shifts the boundary rather than being absorbed by the majority. The manual review that corrected six labels was therefore not cosmetic; it removed contradictory supervision from exactly the region of the feature space where the model must learn the negation pattern.

---

## PAGE 14 — EXPLORATORY DATA ANALYSIS (1)

**3.5 Exploratory Data Analysis**

Exploratory analysis was performed before modelling to establish whether simple surface statistics could separate the classes, and to identify vocabulary that would later explain the model’s errors. Five visualisations were produced by the analysis script and are reproduced below.

**Table 3.5: Message length statistics (characters)**

| Statistic | ERROR | NON_ERROR | All |
|---|---|---|---|
| Minimum | 8 | 13 | 8 |
| Mean | 39.0 | 35.5 | 37.26 |
| Median | 38.0 | 35.5 | 37.0 |
| Maximum | 74 | 59 | 74 |

**[INSERT FIGURE 3.2 HERE — `ml/log-classifier/outputs/eda/02_message_length_distribution.png`]**

**Figure 3.2: Distribution of message length across the corpus.**

**[INSERT FIGURE 3.3 HERE — `ml/log-classifier/outputs/eda/03_message_length_by_label.png`]**

**Figure 3.3: Message length by class.**

The length distributions overlap substantially. Error messages are, on average, three and a half characters longer, which reflects the tendency of failure reports to name the failing subsystem, but the ranges coincide almost completely. A classifier that used length alone would therefore perform close to chance. This observation justified the decision to invest in semantic features rather than hand-crafted surface statistics, and it explains why the final model receives only the raw message text.

The presence of very short messages is also notable. `deadlock` is eight characters long and carries no context beyond the word itself. Such messages are intrinsically hard for a bag-of-words model because there is no surrounding token to disambiguate them, and they reappear in the error analysis in Section 6.6.

---

## PAGE 15 — EXPLORATORY DATA ANALYSIS (2) AND SPLIT

**[INSERT FIGURE 3.4 HERE — `ml/log-classifier/outputs/eda/04_top_words_by_label.png`]**

**Figure 3.4: Most frequent words by class.**

**[INSERT FIGURE 3.5 HERE — `ml/log-classifier/outputs/eda/05_tfidf_top_features.png`]**

**Figure 3.5: Highest-weight TF-IDF features in the corpus.**

The vocabulary analysis confirms that the classes are separable but not trivially so. Failure messages are dominated by diagnostic nouns and states: `failure`, `connection`, `unavailable`, `database`, `redis`, `timeout`. Benign messages are dominated by completion and monitoring vocabulary: `completed`, `successfully`, `monitoring`, `recovered`. Crucially, the words `error` and `failure` appear in both classes, because benign statements such as `Failure count remains at zero` are deliberately included. A unigram model that assigns a large positive weight to the token “error” will therefore produce false positives, and the model must learn from the surrounding tokens, particularly negation markers such as `no`, `not`, `zero` and `without`.

This finding drove two design decisions described in Chapter 4: stop words are not removed, because the standard English stop-word list contains `no`, `not`, `cannot` and `never`; and character n-grams are added, because they capture morphological variants such as `timeout` and `timed out` that a word-level vocabulary treats as unrelated.

**3.6 Train–Test Partitioning**

**Table 3.6: Stratified 80/20 partition**

| Partition | Records | ERROR | NON_ERROR |
|---|---|---|---|
| Training (`train.csv`) | 988 | 494 | 494 |
| Testing (`test.csv`) | 248 | 124 | 124 |
| **Total** | **1,236** | **618** | **618** |

The split is stratified by label and uses `random_state=42`. Stratification guarantees that both partitions preserve the 50/50 ratio, which prevents a misleading test score caused by an accidental class imbalance. The split is performed after de-duplication and before any vectoriser is fitted, and the vectoriser is fitted only on the training partition, so no test vocabulary leaks into the feature space. Because many messages share lexical templates, a random split can still place near-duplicate sentences on both sides; Section 4.5 describes the group-aware protocol used to quantify that optimism.

---

## PAGE 16 — PREPROCESSING PIPELINE SUMMARY

**3.7 Preprocessing Pipeline Summary**

The complete preprocessing path from raw corpus to model-ready input is summarised below. Each step is implemented in code and can be re-executed from a clean checkout.

1. **Load** the raw corpus from `dataset/ml/processed/error_classification.csv`.
2. **Validate** every row: the label must be one of `ERROR` or `NON_ERROR`; the message must be a non-empty string after trimming.
3. **Normalise** whitespace by collapsing repeated spaces and removing leading and trailing spaces.
4. **De-duplicate** exact message texts and reject any message that carries two different labels.
5. **Persist** the cleaned corpus to `ml/log-classifier/data/processed/error_classification_clean.csv`.
6. **Partition** the cleaned corpus into stratified 80/20 training and test sets with a fixed seed.
7. **Fit** the TF-IDF vectorisers on the training messages only.
8. **Transform** the test messages with the fitted vectorisers.
9. **Train** the Logistic Regression classifier on the transformed training matrix.
10. **Serialise** the fitted vectorisers and classifier as one pipeline object.

Three preprocessing choices are worth recording because they are departures from common defaults. First, no stemming or lemmatisation is applied. Character n-grams already absorb inflection, and aggressive stemming would merge distinct technical terms such as `connection` and `connected` while destroying the negations that carry the class signal. Second, stop words are retained for the reason given in Section 3.5. Third, no text is lower-cased manually; the vectorisers perform case folding internally, which keeps the raw message available for display in the dashboard and for human review of misclassifications.

The pipeline is deliberately minimal. Every transformation is either necessary for correctness (validation, leakage control) or justified by an observed property of the data (negations, morphological variants). Transformations that could not be justified empirically, such as TF-IDF pruning by document frequency or the removal of punctuation, were not applied merely because they are conventional.

---

## PAGE 17 — CHAPTER 4: METHODOLOGY

**4: METHODOLOGY AND ALGORITHM IMPLEMENTATION**

**4.1 Proposed Methodology**

The project follows a supervised text-classification methodology with five phases. The first phase prepares the corpus, as described in Chapter 3. The second phase converts each message into a sparse numerical vector using two complementary TF-IDF representations. The third phase fits a Logistic Regression classifier on the training vectors and selects its hyperparameters through cross-validation. The fourth phase evaluates the fitted model on a held-out partition and under a group-aware cross-validation protocol that controls for template overlap. The fifth phase packages the fitted pipeline as an inference service and integrates it with the platform.

**[INSERT FIGURE 4.1 HERE — `report/figures/fig_workflow.png`]**

**Figure 4.1: End-to-end classification workflow, from raw log message to structured prediction.**

The workflow is intentionally linear at inference time. A message is validated, transformed by the fitted vectorisers, scored by the classifier and converted into a structured response. No external service is called, no database is consulted and no random element is involved, so identical input always produces identical output. This determinism is a requirement for operational use: an alert that fires once and then cannot be reproduced is difficult to defend during an incident review.

Training is separated from inference by a serialised artefact. The artefact contains the two vectorisers and the classifier, which guarantees that the exact vocabulary and weighting learned during training are the ones applied in production. A common failure mode in text pipelines is to re-fit the vectoriser at serving time on a different corpus; the single-artefact design makes that mistake impossible.

---

## PAGE 18 — ALGORITHM SELECTION

**4.2 Selection of the AI/ML Algorithm**

Five candidate algorithms were considered. All are supervised classifiers that accept sparse feature vectors and are available in scikit-learn or XGBoost.

**Table 4.1: Comparison of candidate algorithms**

| Algorithm | Strengths for this problem | Limitations | Decision |
|---|---|---|---|
| Multinomial Naive Bayes | Extremely fast; strong baseline for bag-of-words | Conditional independence assumption; poorly calibrated probabilities; sensitive to correlated n-grams | Rejected |
| Linear Support Vector Machine | Strong margin on high-dimensional sparse data | Scores are not probabilities without additional calibration; less interpretable | Rejected |
| Decision Tree / Random Forest | Non-linear interactions; no scaling required | High variance on sparse text; splits on rare tokens; large model | Rejected |
| XGBoost | Strong tabular performance; handles interactions | Poor fit for very high-dimensional sparse text; slower; harder to justify per-token | Rejected |
| **Logistic Regression** | Linear decision boundary suited to sparse n-grams; calibrated probabilities; interpretable coefficients; milliseconds to train and infer | Cannot model word order beyond n-grams; linear boundary | **Selected** |

Logistic Regression was selected for four reasons. First, text classification with TF-IDF features is close to linearly separable in the region that matters, so a linear model captures most of the available signal without the variance of a tree ensemble. Second, the model outputs a calibrated probability, which the platform needs in order to attach a confidence to each prediction and to support thresholding. Third, the coefficients are directly inspectable: the weight of a token such as `refused` or `successfully` can be read from the model, which makes the behaviour explainable during a viva and during incident review. Fourth, training and inference are fast enough to re-train the model on every dataset revision and to score messages inline without a GPU.

The choice is not a claim that Logistic Regression is the best possible model. A transformer encoder would capture word order and long-range context and would likely improve the hardest cases. It would also increase model size from 289 KB to hundreds of megabytes, add latency, and require hardware that is not available in the deployment environment. Chapter 7 treats that trade-off as future work. For the present dataset and constraints, the linear model is the defensible choice.

---

## PAGE 19 — FEATURE ENGINEERING

**4.3 Feature Engineering with TF-IDF**

Term Frequency–Inverse Document Frequency (TF-IDF) converts a message into a sparse vector whose entries weight each n-gram by how often it occurs in the message and how rare it is across the corpus. The term frequency of term *t* in message *d* is

  tf(*t*, *d*) = 1 + log(count(*t*, *d*))

which is the sublinear variant: a term that occurs ten times is not weighted ten times as heavily as a term that occurs once, because repetition in a short log message usually reflects phrasing rather than importance. The inverse document frequency is

  idf(*t*) = log((1 + *N*) / (1 + df(*t*))) + 1

where *N* is the number of training messages and df(*t*) is the number of messages containing *t*. The weight is the product of the two terms, followed by L2 normalisation of the message vector so that long and short messages are comparable.

Two vectorisers are combined with a scikit-learn `FeatureUnion`.

**Table 4.2: TF-IDF configuration**

| Block | Analyser | N-gram range | `min_df` | Purpose |
|---|---|---|---|---|
| Word | word | 1–2 | 1 | Vocabulary and short phrases such as `connection refused` and `not exceeded` |
| Character | `char_wb` | 3–5 | 2 | Robustness to unseen phrasing, inflection and typographical variation |

Both blocks use `lowercase=True` and `sublinear_tf=True`. The word block keeps every term that appears at least once, because the corpus is small and rare tokens such as `deadlock` are exactly the ones that carry signal. The character block operates within word boundaries, so it does not create n-grams that span two words, and it requires a term to appear in at least two messages to suppress one-off noise. Together the two blocks produce 10,135 features on the training partition.

The character block is the main defence against vocabulary mismatch. In a production stream, the same failure may be written as `timeout`, `timed out` or `time-out`; a word-level model treats these as unrelated, while a character model shares the substrings `time` and `out` across all three. The word block remains necessary because character n-grams alone lose the composition of multi-word phrases.

---

## PAGE 20 — LOGISTIC REGRESSION

**4.4 Logistic Regression Classifier**

Logistic Regression models the log-odds of the positive class as a linear function of the feature vector:

  log(*p* / (1 − *p*)) = *w*ᵀ*x* + *b*

so the predicted probability that a message belongs to `ERROR` is

  *p*(ERROR | *x*) = 1 / (1 + exp(−(*w*ᵀ*x* + *b*)))

The parameters *w* and *b* are estimated by minimising the L2-regularised negative log-likelihood:

  *J*(*w*, *b*) = −(1/*n*) Σ [*y*ᵢ log *p*ᵢ + (1 − *y*ᵢ) log(1 − *p*ᵢ)] + (1 / (2*C*)) ‖*w*‖²

The regularisation strength is controlled by *C*, the inverse of the penalty coefficient. A small *C* shrinks the weights aggressively and reduces variance; a large *C* allows the model to fit rare tokens more closely. The selected value is *C* = 8.0, chosen by group-aware cross-validation rather than by the random split. The solver is `lbfgs`, a quasi-Newton method that is well suited to the smooth convex objective, with `max_iter=3000` to guarantee convergence on the sparse design matrix.

The class weight is set to `balanced`, which re-weights the loss by the inverse class frequency. With the current 50/50 corpus this has almost no effect, but it protects the boundary if a future revision is imbalanced. The decision threshold is the default 0.5: a message is classified as `ERROR` when *p*(ERROR | *x*) ≥ 0.5. Section 6.7 examines the sensitivity of the result to that choice and explains why the threshold was not tuned on the test set.

Because the model is linear, each feature has a single coefficient that can be read as evidence for or against failure. Positive weights concentrate on diagnostic tokens such as `refused`, `unavailable`, `timeout` and `crash`; negative weights concentrate on completion and negation tokens such as `successfully`, `healthy`, `no` and `zero`. This transparency is valuable in an operational setting, where an engineer must be able to ask why a particular message was flagged.

---

## PAGE 21 — EVALUATION PROTOCOL

**4.5 Evaluation Protocol**

Three complementary protocols are reported, because a single number would hide the effect of template overlap.

**Held-out test set.** The model is fitted on the 988 training messages and evaluated once on the 248 test messages. This is the development metric and the one most readers expect.

**Stratified 5-fold cross-validation.** The training partition is split into five folds that preserve the class ratio; the model is fitted five times and scored on the held-out fold each time. This estimates the variance of the result rather than a single point value.

**Group-aware stratified 5-fold cross-validation.** Messages are grouped by a lexical template signature, computed by lower-casing the text, replacing every digit with `#`, extracting alphabetic tokens and sorting the unique tokens. All messages that share a signature are placed in the same fold, so near-duplicate sentences cannot appear in both the training and the validation side. Every fold still preserves the class ratio. This is the honest generalisation estimate, because it simulates the deployment condition in which the model meets phrasing it has not seen.

The metrics are defined as follows, with `ERROR` treated as the positive class:

- Accuracy = (TP + TN) / (TP + TN + FP + FN)
- Precision = TP / (TP + FP)
- Recall = TP / (TP + FN)
- F1 = 2 × Precision × Recall / (Precision + Recall)

Recall receives particular attention. In an observability context, a false negative is a failure that the platform did not report, while a false positive is an investigation that turns out to be unnecessary. The first is usually more expensive, so the model is tuned to keep recall high without allowing false positives to become so frequent that the output is ignored. ROC-AUC and average precision are reported as threshold-independent summaries, and the confusion matrix is reported in full so that the reader can recompute any derived metric.

---

## PAGE 22 — SYSTEM ARCHITECTURE

**4.6 System Architecture**

The classifier is one component of a larger observability platform. The platform ingests logs from services, normalises them into a canonical event schema, streams them through Kafka, applies the classifier and downstream correlation, persists the results and presents them in a web dashboard.

**[INSERT FIGURE 4.2 HERE — `report/figures/fig_architecture.png`]**

**Figure 4.2: High-level architecture of the observability platform.**

**Table 4.3: System components**

| Component | Technology | Responsibility |
|---|---|---|
| Dashboard | Next.js 16, React 19 | Live logs, incidents, anomalies, analytics |
| Backend API | NestJS 11, TypeScript | Authentication, tenancy, ingestion, orchestration |
| Event stream | Apache Kafka 3.9 | Buffering and fan-out of normalised log events |
| ML service | FastAPI, scikit-learn | Binary log classification and confidence |
| Cache | Redis 7 | Rate limiting and short-lived state |
| Database | Supabase (managed PostgreSQL) | Logs, incidents, organisations, projects, API keys |

A prediction request follows a fixed path. The browser calls the backend at `POST /api/v1/organizations/:orgId/projects/:projectId/logs/predict` with the user’s session token. The backend validates the session, checks that the user belongs to the organisation and that the project belongs to the organisation, and forwards the message to the ML service at `POST /predict` over the internal Docker network. The ML service verifies the shared internal token, applies the serialised pipeline and returns the classification, the boolean flag and the confidence. The backend maps the response into its standard envelope and returns it to the dashboard.

Two properties of this design matter for the report. First, the ML service is not exposed to the host or to the public internet; it is reachable only from the backend container, and it rejects requests that do not carry the internal token. Second, the backend is the only caller, which means that authentication, tenancy and rate limiting are enforced in one place and the model service can remain a small, stateless function.

---

## PAGE 23 — GUI DESIGN (1)

**4.7 GUI Design**

The dashboard is a dark, high-contrast interface built with Next.js, React and Tailwind CSS. It is organised around a persistent left navigation rail with entries for Organisations, Dashboard, Logs, Incidents, Anomalies and Settings, and a top bar that shows the active organisation, the active project, a global search field and the current system status. The design goal is density without clutter: operational data is presented in compact cards and tables, and colour is reserved for state (healthy, degraded, failed) rather than decoration.

**[INSERT FIGURE 4.3 HERE — `report/screenshots/Screenshot (659).png`]**

**Figure 4.3: Organisations page, showing organisation cards and the create action.**

The Organisations page is the entry point after login. Each card represents a tenant, shows its slug and provides an explicit “Open Organisation” action. The selected organisation is highlighted with a check mark, which makes the active tenancy unambiguous before the user moves into project-scoped views.

**[INSERT FIGURE 4.4 HERE — `report/screenshots/Screenshot (662).png`]**

**Figure 4.4: Projects catalog inside an organisation.**

The Projects catalog lists the projects that belong to the selected organisation. Each card shows the project name, slug, description, status badge and an “Open” action, with a settings affordance for project-level configuration. The layout scales horizontally, so an organisation with many projects remains readable.

---

## PAGE 24 — GUI DESIGN (2)

**[INSERT FIGURE 4.5 HERE — `report/screenshots/Screenshot (658).png`]**

**Figure 4.5: System overview dashboard with live operational metrics.**

The Dashboard presents four headline metrics (total logs, errors, active incidents and error rate), a log-volume chart, an error-trend chart and a recent-incidents table. The cards are deliberately large and the values are typographically dominant, so an engineer can assess system health at a glance. The empty state shown in the figure is expected when a fresh project has not yet received traffic; the same layout fills as logs are ingested.

**[INSERT FIGURE 4.6 HERE — `report/screenshots/Screenshot (663).png`]**

**Figure 4.6: Incidents page with status filters.**

The Incidents page groups operational events by status: all, open, acknowledged and resolved. The filter row is persistent, and the empty state is explicit rather than a blank panel. This page is the downstream consumer of the classifier: a message classified as an error can be correlated into an incident, and the incident can then be acknowledged or resolved by a team member.

The interface follows three design rules that are worth stating because they affect how the model output is consumed. First, a prediction is never presented without its confidence, so the user can distinguish a borderline call from a decisive one. Second, the classifier panel is embedded in the Logs page rather than hidden in a separate tool, because that is where an engineer is already reading messages. Third, failure states are shown as text and colour together, so the interface remains usable for colour-blind users and in low-contrast environments.

---

## PAGE 25 — CHAPTER 5: CODE IMPLEMENTATION

**5: CODE IMPLEMENTATION**

**5.1 Project Structure**

The machine-learning component is self-contained inside the repository and follows the same separation of concerns as the rest of the platform.

```text
ml/log-classifier/
├── data/processed/          cleaned corpus, train.csv, test.csv
├── models/                  error_classifier.joblib
├── outputs/                 EDA figures and CE-1 summary
├── src/
│   ├── ce1_analysis.py      validation, cleaning, EDA, split
│   ├── train.py             feature pipeline, training, evaluation
│   ├── predict.py           command-line inference helper
│   ├── api.py               FastAPI inference service
│   └── inspect_model.py     coefficient and artefact inspection
├── tests/test_api.py        API and authentication tests
├── Dockerfile               inference container
└── requirements.txt         pinned Python dependencies
```

The separation is deliberate. `ce1_analysis.py` owns the data contract and can be re-run whenever the corpus changes. `train.py` owns the model contract and writes a single artefact. `api.py` owns the serving contract and contains no training logic. `predict.py` provides a thin command-line wrapper for manual checks. This structure means that a change to the model never requires a change to the service, and a change to the request schema never requires retraining.

**5.2 Dataset Preparation**

The preparation script validates the corpus, removes duplicates and conflicts, computes the summary statistics used in Chapter 3, produces the five EDA figures and writes the stratified partitions. Its output is recorded in `outputs/ce1_summary.txt`, which reports 1,236 records, two columns, zero missing values, zero duplicates, zero conflicts and a 50/50 class split. The script is deterministic: the split uses `random_state=42`, so re-running it reproduces `train.csv` and `test.csv` byte-for-byte.

Two implementation details are worth noting. The script normalises whitespace before duplicate detection, so two rows that differ only by spacing are treated as duplicates. It also checks for conflicting labels after normalisation, so a message cannot appear once as `ERROR` and once as `NON_ERROR`. Both checks are cheap and both prevent a class of silent data corruption that would otherwise be invisible during training.

---

## PAGE 26 — FEATURE EXTRACTION AND MODEL PIPELINE

**5.3 Feature Extraction and Model Pipeline**

The complete feature and model definition is expressed as one scikit-learn `Pipeline`. This guarantees that the same transformations are applied during training and inference.

```python
WORD_TFIDF_PARAMS = dict(
    lowercase=True, stop_words=None, ngram_range=(1, 2),
    min_df=1, sublinear_tf=True,
)
CHAR_TFIDF_PARAMS = dict(
    analyzer="char_wb", ngram_range=(3, 5),
    min_df=2, sublinear_tf=True,
)
CLASSIFIER_PARAMS = dict(
    C=8.0, max_iter=3000,
    class_weight="balanced", solver="lbfgs",
)

def build_pipeline() -> Pipeline:
    return Pipeline([
        ("tfidf", FeatureUnion([
            ("word", TfidfVectorizer(**WORD_TFIDF_PARAMS)),
            ("char", TfidfVectorizer(**CHAR_TFIDF_PARAMS)),
        ])),
        ("classifier", LogisticRegression(**CLASSIFIER_PARAMS)),
    ])
```

The `FeatureUnion` concatenates the output of the two vectorisers horizontally. If the word block produces *p* features and the character block produces *q*, the combined vector has *p* + *q* dimensions; on the training partition this is 10,135. Both blocks are sparse, so the combined matrix remains sparse and the classifier never materialises a dense representation.

The code is deliberately declarative. Hyperparameters are named constants rather than literals buried in a function call, which makes the configuration auditable and makes it possible to change one value without touching the pipeline structure. The `build_pipeline()` function is called separately for every cross-validation fold, so each fold receives a fresh vectoriser that is fitted only on that fold’s training data. This is the mechanism that prevents vocabulary leakage between folds.

The `stop_words=None` setting is the single most consequential line in the configuration. Scikit-learn’s English stop-word list contains `no`, `not`, `cannot`, `never` and `none`. Removing them makes `No errors detected during the health verification` lexically almost identical to `errors detected during the health verification`, which was the principal cause of false positives in the earlier baseline. Keeping stop words costs a few thousand extra dimensions and buys the negation signal that the task depends on.

---

## PAGE 27 — MODEL TRAINING AND EVALUATION

**5.4 Model Training and Evaluation**

Training is a short, deterministic sequence: load the partitions, run cross-validation on the training partition, fit on the full training partition, evaluate on the test partition, run group-aware cross-validation on the complete corpus, and serialise the fitted pipeline.

```python
cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
cv_results = cross_validate(
    build_pipeline(), X_train, y_train, cv=cv,
    scoring=("accuracy", "f1_macro"), n_jobs=1,
)

pipeline = build_pipeline()
pipeline.fit(X_train, y_train)
y_pred = pipeline.predict(X_test)
report_metrics(y_test, y_pred, "HELD-OUT TEST SET")

groups = df_all["message"].map(template_signature).to_numpy()
group_pred = cross_val_predict(
    build_pipeline(), df_all["message"], df_all["label"],
    cv=StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=42),
    groups=groups, n_jobs=1,
)
report_metrics(df_all["label"], group_pred, "GROUP-AWARE 5-FOLD CV")
```

`report_metrics()` prints accuracy, per-class precision, recall and F1, the full `classification_report`, and a labelled confusion matrix. The same function is used for every protocol, so the numbers in Chapter 6 are directly comparable.

The group key is produced by `template_signature()`, which lower-cases the message, replaces every digit with `#`, extracts the alphabetic tokens and sorts the unique tokens. Two messages that differ only in a port number, an identifier or word order therefore receive the same key and are kept in the same fold. This is a deliberately conservative definition of similarity: it treats paraphrases as distinct, which means the group-aware estimate is not artificially pessimistic, while still preventing the obvious leak of an identical template on both sides.

The script also performs a serialisation round-trip check. It reloads the saved artefact and scores three hand-written messages, including two negations, to confirm that the reloaded pipeline reproduces the expected predictions and probabilities.

---

## PAGE 28 — SERIALISATION AND INFERENCE API

**5.5 Model Serialisation**

The fitted pipeline is persisted with `joblib` to `models/error_classifier.joblib`, a single file of approximately 289 KB that contains the two vectorisers and the classifier. Serialising the pipeline rather than the classifier alone is the critical decision: it guarantees that the vocabulary, the IDF weights and the coefficient vector always travel together.

```python
joblib.dump(pipeline, models_dir / "error_classifier.joblib")
reloaded = joblib.load(model_path)
```

A joblib artefact is safe here because it is produced and consumed by the same trusted codebase. It would not be safe to load an artefact supplied by an untrusted party, because joblib deserialisation can execute code. The inference service therefore loads exactly one artefact, from a path fixed at build time, and never accepts a model from a request.

**5.6 Inference API**

The model is served by a FastAPI application with two endpoints. `GET /health` is public and reports the service status, the model file, the model name and version, and the class labels. `POST /predict` requires the `X-Internal-Token` header and accepts a JSON body containing one field, `message`.

The service is intentionally minimal. It performs no database access, no logging of message content beyond the request record, and no model selection at runtime. A prediction is a pure function of the message and the loaded artefact. This makes the service easy to test, easy to containerise and easy to reason about during an incident.

Authentication is fail-closed. If `ML_SERVICE_SECRET` is missing or blank at startup in production, the application raises an error and refuses to start. If the secret is present but the request omits the header or supplies the wrong value, the service returns `401`. If the secret is missing at request time, the service returns `500` rather than silently allowing the request. These behaviours are covered by explicit tests, because a security control that fails open is worse than no control at all.

---

## PAGE 29 — API CONTRACT

```python
def verify_internal_auth(
    x_internal_token: str | None = Header(None, alias="X-Internal-Token")
):
    if not INTERNAL_SECRET:
        raise HTTPException(status_code=500, detail="... misconfigured ...")
    if not x_internal_token or x_internal_token != INTERNAL_SECRET:
        raise HTTPException(status_code=401, detail="Unauthorized ...")

@app.post("/predict")
def predict(req: PredictRequest,
            x_internal_token: str | None = Header(None, alias="X-Internal-Token")):
    verify_internal_auth(x_internal_token)
    msg = req.message.strip()
    if not msg:
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    pred = pipeline.predict([msg])[0]
    idx = list(pipeline.classes_).index(pred)
    conf = float(pipeline.predict_proba([msg])[0][idx])
    return {"classification": str(pred), "isError": bool(pred == "ERROR"),
            "confidence": round(conf, 4), "modelName": MODEL_NAME,
            "modelVersion": MODEL_VERSION}
```

**Table 5.1: Prediction request and response**

| Field | Direction | Type | Constraint |
|---|---|---|---|
| `X-Internal-Token` | Header | string | Must equal the configured secret |
| `message` | Request | string | 1–4096 characters after trimming |
| `classification` | Response | string | `ERROR` or `NON_ERROR` |
| `isError` | Response | boolean | True when the class is `ERROR` |
| `confidence` | Response | float | Probability of the predicted class, 0–1 |
| `modelName` | Response | string | `log-classifier` |
| `modelVersion` | Response | string | `1.0.0` |

**Table 5.2: Error responses**

| Status | Condition |
|---|---|
| 400 | Message is empty or whitespace only |
| 401 | Internal token is missing or incorrect |
| 422 | Request body fails schema validation, for example a message longer than 4096 characters |
| 500 | Service secret is not configured at runtime (fail-closed) |

A representative exchange is:

```json
POST /predict
{ "message": "Fatal error: database connection refused on port 5432" }

200 OK
{ "classification": "ERROR", "isError": true, "confidence": 0.9412,
  "modelName": "log-classifier", "modelVersion": "1.0.0" }
```

---

## PAGE 30 — BACKEND INTEGRATION AND SCREENSHOTS

**5.7 Backend Integration**

The backend exposes the classifier through a project-scoped route:

```text
POST /api/v1/organizations/:orgId/projects/:projectId/logs/predict
```

The request passes through three guards before it reaches the prediction service. The JWT guard authenticates the session, the organisation membership guard checks that the user belongs to the organisation, and the project scope guard checks that the project belongs to that organisation. The prediction service then calls the ML service over the internal Docker network, enforces a timeout, and maps the response into the platform’s standard envelope:

```json
{ "success": true, "data": { "classification": "ERROR",
  "isError": true, "confidence": 0.94 }, "message": "" }
```

Failures are mapped rather than leaked. A timeout becomes `503 ML prediction service timed out`; a non-200 response from the ML service becomes `503 ML prediction service error`; an empty message becomes `400`. The browser therefore never sees an internal token, an internal hostname or a stack trace.

This placement is an architectural choice, not an implementation accident. Keeping the classifier behind the backend means that tenancy, authorisation and rate limiting are enforced once, in the component that already owns them. The ML service can remain a stateless function with a single security boundary, and the dashboard can call one API instead of two.

**5.8 Project Screenshots**

**[INSERT FIGURE 5.1 HERE — placeholder; retake the Logs page after the internal-token fix]**

**Figure 5.1: AI Log Classifier panel on the Logs page, showing an ERROR prediction with its confidence.**

The classifier panel is embedded in the Logs page, directly above the log table. It accepts a message, offers two sample inputs (one error, one normal) and returns the predicted class and confidence inline. The placement is intentional: an engineer who is already reading messages can test the model without leaving the page, and the same component is used during the viva demonstration.

---

## PAGE 31 — CHAPTER 6: TESTING AND RESULTS

**6: TESTING AND RESULTS**

**6.1 Testing Strategy**

Testing was performed at four levels. Each level targets a different failure mode, and no level is treated as a substitute for another.

**Unit tests (ML service).** Ten tests exercise the inference API directly with FastAPI’s test client. They cover the public health endpoint, a positive prediction, a negative prediction, an empty message, an oversized message, missing configuration, blank configuration, a missing token, an incorrect token and a valid token.

**Table 6.1: Inference API test suite**

| Test | Expected result |
|---|---|
| Health endpoint | 200, model name and classes reported |
| Error message prediction | 200, `classification = ERROR`, confidence ≥ 0.5 |
| Normal message prediction | 200, response contains classification and confidence |
| Empty message | 400, “Message cannot be empty” |
| Oversized message (4,097 characters) | 422, schema validation error |
| Secret missing | 500, fail-closed |
| Secret blank | 500, fail-closed |
| Token missing | 401 |
| Token incorrect | 401 |
| Token valid | 200 |

**Service-level tests.** The backend prediction service is covered by Jest tests that verify the rejection of empty and whitespace-only messages, the correct mapping of a successful ML response, the propagation of a non-200 response as `503`, and the propagation of a network failure as `503`. The tests inject a mock `fetch`, so they run without a live ML service.

**System and UI tests.** The dashboard is exercised manually through the full flow: create an organisation, create a project, generate an API key, open the Logs page and submit a message to the classifier. The screenshots in Chapter 4 and Figure 5.1 were captured during this flow.

**Non-functional tests.** The service is checked for fail-closed behaviour under missing configuration and for deterministic output on repeated calls. Inference itself completes in milliseconds; observed end-to-end response times during development were around one to two seconds, dominated by database access in the backend rather than by the classifier.

---

## PAGE 32 — PERFORMANCE METRICS AND HELD-OUT RESULTS

**6.2 Performance Metrics**

Accuracy is the proportion of messages classified correctly. It is reported because the corpus is balanced, which makes it interpretable, but it is never reported alone. Precision answers the question “when the model says ERROR, how often is it right?” Recall answers “of all the real errors, how many did the model find?” F1 balances the two. Macro F1 averages the per-class F1 scores, so a model that performs well on one class and poorly on the other cannot hide behind a high accuracy. ROC-AUC summarises the ranking quality across all thresholds, and average precision summarises the precision–recall trade-off. The confusion matrix is reported in full because every other metric is a function of its four counts.

For this application, recall on `ERROR` is the primary operational metric. A missed failure delays detection, which is exactly the problem the platform exists to solve. Precision is the constraint: if false alarms become too frequent, engineers stop trusting the classifier and the feature is abandoned. The results are therefore read as “high recall at acceptable precision”, not as a single leaderboard score.

**6.3 Held-Out Test Results**

**Table 6.2: Held-out test performance (248 messages)**

| Metric | Score |
|---|---|
| Accuracy | **91.53%** (0.9153) |
| ERROR precision | 88.72% |
| ERROR recall | **95.16%** |
| ERROR F1 | 91.83% |
| NON_ERROR precision | 94.78% |
| NON_ERROR recall | 87.90% |
| NON_ERROR F1 | 91.21% |
| Macro F1 | 91.52% |
| ROC-AUC | 0.970 |
| Average precision | 0.974 |

**Table 6.3: Classification report**

| Class | Precision | Recall | F1 | Support |
|---|---|---|---|---|
| ERROR | 0.8872 | 0.9516 | 0.9183 | 124 |
| NON_ERROR | 0.9478 | 0.8790 | 0.9121 | 124 |
| Macro average | 0.9175 | 0.9153 | 0.9152 | 248 |
| Weighted average | 0.9175 | 0.9153 | 0.9152 | 248 |

**[INSERT FIGURE 6.1 HERE — `report/figures/fig_confusion_matrix.png`]**

**Figure 6.1: Confusion matrix on the held-out test set.**

The matrix contains 109 true negatives, 15 false positives, 6 false negatives and 118 true positives. The asymmetry is deliberate: the model misses six failures out of 124, while raising fifteen false alarms out of 124 benign messages. In operational terms, it catches 95.16 percent of failures and requires roughly one unnecessary investigation for every eight genuine ones.

---

## PAGE 33 — ROC, PRECISION–RECALL AND PER-CLASS PERFORMANCE

**[INSERT FIGURE 6.2 HERE — `report/figures/fig_per_class_metrics.png`]**

**Figure 6.2: Per-class precision, recall and F1 on the held-out test set.**

**[INSERT FIGURE 6.3 HERE — `report/figures/fig_roc_pr.png`]**

**Figure 6.3: ROC curve (left) and precision–recall curve (right).**

The ROC curve rises steeply and reaches an AUC of 0.970, which means that a randomly chosen error message is ranked above a randomly chosen benign message 97 percent of the time. The precision–recall curve is more informative for the operational question because it focuses on the positive class. Average precision is 0.974; precision remains above 0.93 up to 90 percent recall and falls to 0.86 at 95 percent recall, which is the trade-off the default threshold accepts.

The per-class chart shows the trade-off clearly. Recall for `ERROR` is higher than recall for `NON_ERROR`, which is the intended direction: the model is biased towards flagging rather than ignoring. That bias costs precision on the error class and produces the fifteen false positives analysed in Section 6.6. A deployment that valued precision over recall could move the threshold upward, as Section 6.7 shows, but the default is chosen to match the cost structure of incident detection.

The gap between the ROC-AUC and the accuracy is also worth noting. The model ranks messages well even when it classifies them incorrectly, because the errors cluster near the decision boundary. This is why confidence is exposed alongside the label: a borderline prediction is visibly different from a decisive one.

---

## PAGE 34 — CROSS-VALIDATION RESULTS

**6.4 Cross-Validation Results**

**Table 6.4: Comparison of evaluation protocols**

| Protocol | Data | Accuracy | Macro F1 |
|---|---|---|---|
| Held-out random split | 988 train / 248 test | 91.53% | 91.52% |
| Stratified 5-fold CV | 988 training messages | 87.95% ± 2.87% | 87.92% ± 2.90% |
| Group-aware 5-fold CV | all 1,236 messages | 89.32% ± 2.61% | 89.31% ± 2.62% |

The group-aware folds score 92.34, 90.28, 86.64, 85.83 and 91.50 percent. The spread of roughly six percentage points is informative: the model’s performance depends on which templates happen to fall into the validation fold, which is expected for a corpus of this size. The mean of 89.32 percent is the figure quoted for unseen phrasing, and it is 2.21 percentage points below the random-split result. That gap is the measured optimism caused by template overlap.

The stratified cross-validation on the training partition scores slightly lower than the group-aware run on the full corpus. The two are not directly comparable, because they use different data and different fold constructions. The stratified run estimates variance within the training partition; the group-aware run estimates generalisation to unseen templates across the whole corpus. The report keeps both because they answer different questions, and it quotes the group-aware number whenever a single generalisation estimate is required.

**[INSERT FIGURE 6.4 HERE — `report/figures/fig_cv_comparison.png`]**

**Figure 6.4: Effect of data curation and evaluation protocol on accuracy.**

The figure places the current model in context. The original baseline, trained on 105 rows with word-level TF-IDF and stop-word removal, scored 76.19 percent on its random split. Under the same group-aware protocol, the previous configuration scored 82.70 percent. The current configuration scores 89.32 percent under that protocol and 91.53 percent on the held-out split. The improvement is therefore attributable to the data and feature changes described in Section 6.5, not to a change in the evaluation method.

---

## PAGE 35 — MODEL PROGRESSION AND ERROR ANALYSIS

**6.5 Model Progression and Ablation**

**Table 6.5: Changes from the baseline and their measured effect**

| Change | Effect |
|---|---|
| Keep negations (`stop_words=None`) | Distinguishes `No errors detected` from `errors detected` |
| Add `char_wb` 3–5 features | Tolerates inflection, typos and unseen phrasing |
| Remove 549 duplicate rows | Stops repeated templates from inflating a single pattern |
| Correct 6 labels | Removes contradictory supervision |
| Rebalance to exactly 618/618 | Removes the positive prior towards `ERROR` |
| Add 311 diverse examples | Covers previously unseen failure domains and severity-prefixed lines |
| Tune `C=8`, `sublinear_tf`, `min_df=1` | Selected by group-aware cross-validation |
| **Combined** | **76.19% → 82.70% → 89.32% (group-aware)** |

The ablation is cumulative rather than one-factor-at-a-time, so the table should be read as a sequence of engineering decisions rather than as independent effect sizes. The stop-word setting is the change most directly connected to the dominant error mode, because it restores the negation signal that the previous configuration destroyed. The removal of duplicates changed the effective distribution of the training signal by stopping a small number of templates from dominating the loss. The added examples improved coverage but also made the task harder by introducing more diverse phrasing, which is why the group-aware score is the fair comparison.

**6.6 Error Analysis**

The fifteen false positives and six false negatives were read individually. They are not random noise; they fall into recognisable categories.

**Table 6.6: Representative misclassifications**

| Message | Actual | Predicted | Category |
|---|---|---|---|
| `Worker crash recovery was not needed` | NON_ERROR | ERROR | Negation attached to a failure noun |
| `Previous connection timeout has been fully mitigated` | NON_ERROR | ERROR | Past failure described as resolved |
| `Payment gateway API version is deprecated` | NON_ERROR | ERROR | Warning vocabulary without an operational fault |
| `Log rotation freed 40 gigabytes of disk space` | NON_ERROR | ERROR | Infrastructure noun with a positive verb |
| `TLS handshake completed with the upstream service` | NON_ERROR | ERROR | Technical noun phrase resembling a failure |
| `error establishing a database connection` | ERROR | NON_ERROR | Terse failure with no negation marker |
| `No healthy Redis nodes are available` | ERROR | NON_ERROR | Negation marker used inside a genuine failure |
| `Redis max clients reached` | ERROR | NON_ERROR | Capacity failure phrased as a status |
| `Node condition is NotReady and pods are being evicted` | ERROR | NON_ERROR | Kubernetes state vocabulary |

The false positives share a structural property: they contain infrastructure nouns such as `crash`, `timeout`, `deprecated` or `TLS`, and the token that reverses the meaning (`not needed`, `mitigated`, `completed`) is either separated from the noun or is itself ambiguous. A bag-of-words model with bigrams can capture `not needed` when it is adjacent, but it cannot reliably connect a negation to a noun six tokens earlier.

The false negatives share the opposite property: they are terse, and the failure is implied by a domain-specific state rather than stated with a failure verb. `Redis max clients reached` contains no word that the model associates strongly with failure, because `reached` is also common in benign capacity reports. `No healthy Redis nodes are available` is especially difficult, because the token `no` normally signals a negation and therefore pushes the prediction towards `NON_ERROR`, while the sentence as a whole describes an outage.

These errors are consistent with the known limitations of linear bag-of-words models. They are not evidence of a bug, and they are not fixable by further tuning of `C`. They are the cases that motivate the transformer-based extension discussed in Chapter 7.

---

## PAGE 36 — THRESHOLD AND CONFIDENCE ANALYSIS

**6.7 Threshold and Confidence Analysis**

**[INSERT FIGURE 6.5 HERE — `report/figures/fig_confidence.png`]**

**Figure 6.5: Distribution of model confidence for correct and incorrect predictions.**

Correct predictions are spread across the upper range, with about half above 0.9, while two-thirds of the incorrect predictions fall between 0.5 and 0.75. The overlap is informative rather than disappointing: it shows that errors concentrate near the decision boundary, so a downstream consumer can route low-confidence predictions to human review without retraining the model.

**[INSERT FIGURE 6.6 HERE — `report/figures/fig_threshold.png`]**

**Figure 6.6: Accuracy and ERROR F1 as a function of the decision threshold.**

The threshold sweep shows that accuracy peaks around 0.65 on this test set, at roughly 92.7 percent, and that performance degrades below 0.35 and above 0.75, collapsing at 0.95. The default threshold of 0.5 is retained for three reasons. First, tuning the threshold on the test set would leak test information into the reported result and inflate the score. Second, the gain from 0.5 to 0.65 is small and was not stable across folds when evaluated out-of-fold. Third, a threshold is an operational policy, not a model parameter: a deployment that cares more about recall should lower it, and one that cares more about precision should raise it, and that choice belongs to the platform rather than to the artefact.

The confidence output makes that policy possible without retraining. The service returns the probability of the predicted class, and the backend can apply any threshold it chooses. The default 0.5 is documented so that the behaviour is predictable.

---

## PAGE 37 — OBSERVATIONS AND THREATS TO VALIDITY

**6.8 Observations**

Five observations follow from the results.

1. **The model separates the classes well but not perfectly.** An accuracy of 91.53 percent and a group-aware estimate of 89.32 percent indicate genuine semantic learning, not memorisation of a single template.
2. **Recall is higher than precision on the error class, by design.** The model catches 118 of 124 failures and raises 15 false alarms. This matches the cost structure of incident detection.
3. **Negations are the dominant source of error.** Both directions of failure, false positives on resolved incidents and false negatives on negated outages, involve a negation whose scope the model cannot represent.
4. **The random split overstates generalisation by about two points.** The gap is measured rather than assumed, and the group-aware figure is the one quoted for unseen phrasing.
5. **Confidence is informative.** Incorrect predictions cluster near the boundary, which makes human review of low-confidence cases practical.

**6.9 Threats to Validity**

Four threats qualify the results. *Construct validity:* the labels encode a binary notion of failure, and real incidents often involve degraded-but-not-failed states that the schema cannot express. *Internal validity:* the corpus is curated, so the templates and the vocabulary were chosen by the authors, and the model may exploit regularities that production logs do not share. *External validity:* the dataset is small and English-only, and the deployment environment is a single-node development stack rather than a production cluster. *Statistical validity:* a single 248-message test set has a wide confidence interval, approximately plus or minus 3.5 percentage points at 95 percent confidence, which is why cross-validation is reported alongside it.

These threats do not invalidate the result. They define the claim that the result supports: the model learns the semantic boundary between failure and non-failure messages in this corpus, generalises to unseen templates at approximately 89 percent accuracy, and does so with a transparent and deployable linear model. They do not support a claim of production readiness on arbitrary telemetry, which is why Chapter 7 treats production data as future work.

---

## PAGE 38 — CHAPTER 7: CONCLUSION

**7: CONCLUSION AND FUTURE SCOPE**

**7.1 Conclusion**

This project set out to determine whether a log message can be classified as a failure from its text alone, without relying on the severity field or on hand-written keyword rules. The answer is yes, within the limits of the corpus and the model class.

The work produced five concrete outcomes. First, a curated and documented dataset of 1,236 balanced messages was assembled, cleaned and analysed, with every cleaning action recorded and reproducible. Second, a feature representation was engineered that combines word-level and character-level TF-IDF, preserves negations and tolerates morphological variation. Third, a Logistic Regression classifier was trained and tuned under a leakage-aware protocol, achieving 91.53 percent accuracy on a held-out split and 89.32 percent under group-aware cross-validation. Fourth, the model was packaged as an authenticated FastAPI microservice with fail-closed security, a documented contract and a test suite. Fifth, the service was integrated into a multi-tenant observability platform with a working dashboard.

The results are strongest where the task is semantic and weakest where it requires scope. The model reliably distinguishes `Database connection refused` from `Redis connection established`, and it handles many adversarial benign messages that contain failure vocabulary. It struggles with negations whose scope extends beyond a bigram, and with terse domain-specific failures that contain no failure verb. Those are precisely the cases where a sequence model would help, and they define the next stage of the work.

From an engineering perspective, the project also demonstrates that a small, interpretable model can be a legitimate production component. A 289 KB artefact that trains in seconds, infers in milliseconds and exposes calibrated probabilities is often a better first deployment than a large model that cannot be explained, retrained or served on the available hardware.

---

## PAGE 39 — LIMITATIONS AND FUTURE SCOPE

**7.2 Limitations**

1. **Curated data.** The corpus is a benchmark, not production telemetry. Scores measure in-distribution semantic learning, not zero-shot readiness for arbitrary logs.
2. **Linear model.** TF-IDF with Logistic Regression cannot represent word order beyond bigrams or long-range context, which is the direct cause of the negation errors in Section 6.6.
3. **Binary schema.** The model distinguishes failure from non-failure. It does not classify severity, failure type, affected service or root cause.
4. **Single language.** The corpus is English-only, and the tokenisation assumptions do not transfer to morphologically richer languages.
5. **Template overlap.** The random split overstates generalisation; the group-aware estimate is reported to compensate, but the corpus is still small.
6. **Fixed threshold.** The default 0.5 is not tuned per deployment, and no calibration layer is applied.
7. **No drift monitoring.** The service does not detect vocabulary drift or performance decay after deployment.
8. **Single-node deployment.** Kafka, Redis and the services run on one host, so the platform demonstrates architecture rather than scale.

**7.3 Future Scope**

The immediate extension is a transformer encoder such as DistilBERT or a small domain-adapted model, fine-tuned on the same corpus. That would address the negation-scope limitation directly, at the cost of model size and latency. A second extension is active learning: route low-confidence predictions to a human reviewer, add the corrected labels to the corpus and retrain, which turns deployment into a continuous data-collection loop.

Beyond the classifier, the platform roadmap includes unsupervised anomaly detection with Isolation Forest on log-volume and error-rate series, event correlation across services, root-cause ranking, and alert deduplication. Log-template mining would complement the classifier by grouping messages that share a structure, which would improve both correlation and the explainability of incidents. Model monitoring, including drift detection and periodic re-evaluation, is a prerequisite for any production deployment.

Finally, the inference path can be optimised for throughput by batching requests, exporting the linear model to ONNX, and caching predictions for repeated messages. None of these changes alters the modelling approach; they improve the economics of running it at scale.

---

## PAGE 40 — REFERENCES

**8: APPENDIX AND REFERENCES**

**8.1 References**

1. C. M. Bishop, *Pattern Recognition and Machine Learning*. New York, NY, USA: Springer, 2006.
2. T. Hastie, R. Tibshirani and J. Friedman, *The Elements of Statistical Learning: Data Mining, Inference, and Prediction*, 2nd ed. New York, NY, USA: Springer, 2009.
3. F. Pedregosa et al., “Scikit-learn: Machine learning in Python,” *Journal of Machine Learning Research*, vol. 12, pp. 2825–2830, 2011.
4. G. Salton and C. Buckley, “Term-weighting approaches in automatic text retrieval,” *Information Processing & Management*, vol. 24, no. 5, pp. 513–523, 1988.
5. C. Cortes and V. Vapnik, “Support-vector networks,” *Machine Learning*, vol. 20, no. 3, pp. 273–297, 1995.
6. Y. Freund and R. E. Schapire, “A decision-theoretic generalization of on-line learning and an application to boosting,” *Journal of Computer and System Sciences*, vol. 55, no. 1, pp. 119–139, 1997.
7. T. Chen and C. Guestrin, “XGBoost: A scalable tree boosting system,” in *Proc. 22nd ACM SIGKDD*, 2016, pp. 785–794.
8. J. Devlin, M.-W. Chang, K. Lee and K. Toutanova, “BERT: Pre-training of deep bidirectional transformers for language understanding,” in *Proc. NAACL-HLT*, 2019, pp. 4171–4186.
9. R. Kohavi, “A study of cross-validation and bootstrap for accuracy estimation and model selection,” in *Proc. IJCAI*, 1995, pp. 1137–1143.
10. M. Sokolova and G. Lapalme, “A systematic analysis of performance measures for classification tasks,” *Information Processing & Management*, vol. 45, no. 4, pp. 427–437, 2009.
11. D. Sculley et al., “Hidden technical debt in machine learning systems,” in *Proc. NeurIPS*, 2015, pp. 2503–2511.
12. B. Beyer, C. Jones, J. Petoff and N. R. Murphy, *Site Reliability Engineering: How Google Runs Production Systems*. Sebastopol, CA, USA: O’Reilly Media, 2016.
13. OpenTelemetry Authors, “OpenTelemetry documentation,” 2024. [Online]. Available: https://opentelemetry.io/docs/
14. Apache Software Foundation, “Apache Kafka documentation,” 2024. [Online]. Available: https://kafka.apache.org/documentation/
15. S. Ramírez, “FastAPI documentation,” 2024. [Online]. Available: https://fastapi.tiangolo.com/
16. NestJS, “NestJS documentation,” 2024. [Online]. Available: https://docs.nestjs.com/
17. scikit-learn developers, “Working with text data,” 2024. [Online]. Available: https://scikit-learn.org/stable/tutorial/text_analytics/working_with_text_data.html
18. Project repository, “AI Observability Platform: dataset and model documentation,” 2026. [Online]. Available: internal repository, `ml/DATASET.md` and `ml/MODEL.md`.

---

## PAGES 41–46 — APPENDIX A: COMPLETE TRAINING SOURCE CODE

**8.2 Appendix A — Complete Training Source Code**

> **Instruction:** paste the complete contents of `ml/log-classifier/src/train.py` (277 lines) here. Use Courier New or Consolas, 8.5 pt, single spacing, no justification. Do not split identifiers across lines. Add a caption at the top: **Listing A.1: `train.py` — feature pipeline, training and evaluation.**

The file contains, in order: the module docstring with design decisions; the TF-IDF and classifier hyperparameter dictionaries; `build_pipeline()`; `get_data_paths()`; `template_signature()`; `report_metrics()`; and `main()`, which loads the partitions, runs stratified cross-validation, fits and evaluates on the held-out split, runs group-aware cross-validation and serialises the model. Every function is commented at the point where a design decision is made, so the listing doubles as the implementation record for Chapter 4.

The listing is approximately five to six pages at the specified font size. If the department requires the appendix to start on a new page, insert a page break before the caption.

---

## PAGES 47–48 — APPENDIX B: COMPLETE INFERENCE SERVICE SOURCE CODE

**8.3 Appendix B — Complete Inference Service Source Code**

> **Instruction:** paste the complete contents of `ml/log-classifier/src/api.py` (99 lines) here, using the same font and spacing as Appendix A. Add a caption: **Listing B.1: `api.py` — FastAPI inference service with fail-closed internal authentication.**

The file contains the environment loading and startup validation, the CORS configuration, the request schema, `verify_internal_auth()`, the public `/health` endpoint, the authenticated `/predict` endpoint and the response model. It is the implementation reference for Section 5.6 and for the security tests in Section 6.1.

---

## PAGE 49 — APPENDIX C: DATASET SAMPLES

**8.4 Appendix C — Dataset Samples**

**Table C.1: Representative rows from `error_classification.csv`**

| # | Message | Label |
|---|---|---|
| 1 | `deadlock` | ERROR |
| 2 | `connection refused` | ERROR |
| 3 | `Database host refused the connection` | ERROR |
| 4 | `Unable to acquire a connection from the PostgreSQL pool` | ERROR |
| 5 | `Payment provider did not respond before the request deadline` | ERROR |
| 6 | `Worker process terminated prematurely` | ERROR |
| 7 | `Redis max clients reached` | ERROR |
| 8 | `No healthy Redis nodes are available` | ERROR |
| 9 | `User authentication completed successfully` | NON_ERROR |
| 10 | `Redis connection established` | NON_ERROR |
| 11 | `Order transaction committed successfully` | NON_ERROR |
| 12 | `No errors detected during the health verification` | NON_ERROR |
| 13 | `Failure count remains at zero` | NON_ERROR |
| 14 | `Error rate returned to baseline` | NON_ERROR |
| 15 | `Rate limits were not exceeded during the sale` | NON_ERROR |
| 16 | `Crash recovery completed successfully` | NON_ERROR |

The full dataset is supplied with the source code at `dataset/ml/processed/error_classification.csv`. The cleaned corpus and the train–test partitions are reproduced by `ce1_analysis.py` and are also included under `ml/log-classifier/data/processed/`.

---

**END OF REPORT CONTENT**

