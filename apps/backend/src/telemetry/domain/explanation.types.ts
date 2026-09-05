export type ExplanationConfidence = 'low' | 'medium' | 'high';

export interface AIExplanation {
  summary: string;
  observed: string[];
  likelyCauses: string[];
  affectedServices: string[];
  evidence: string[];
  recommendedChecks: string[];
  confidence: ExplanationConfidence;
}

export interface AnomalyExplanation {
  anomaly: {
    anomalyId: string;
    timestamp: string;
    metric: string;
    value: number;
    baselineMean: number;
    baselineStdDev: number;
    zScore: number;
    direction: string;
    severity: string;
    reason: string;
  };
  explanation: AIExplanation;
}
