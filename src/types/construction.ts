export interface Project {
  id: string;
  name: string;
  address: string;
  createdAt: Date;
  updatedAt: Date;
  levels: string[];
  documents: ProjectDocument[];
  takeoffs: Takeoff[];
}

export interface ProjectDocument {
  id: string;
  name: string;
  type: DocumentType;
  uri: string;
  size: number;
  uploadedAt: Date;
  processed: boolean;
  processingStatus: ProcessingStatus;
}

export type DocumentType = 'architectural' | 'structural' | 'specifications' | 'addenda';

export type ProcessingStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface Takeoff {
  id: string;
  projectId: string;
  createdAt: Date;
  updatedAt: Date;
  lineItems: TakeoffLineItem[];
  wasteRules: WasteRules;
  flags: TakeoffFlag[];
  confidence: number;
}

export interface TakeoffLineItem {
  itemId: string;
  uom: UnitOfMeasure;
  qty: number;
  material: MaterialSpec;
  context: ItemContext;
  assumptions: string[];
  confidence: number;
  evidenceRefs: EvidenceReference[];
  enrichmentData?: EnrichmentData;
}

export type UnitOfMeasure = 'EA' | 'LF' | 'SF' | 'BF' | 'LBS';

export interface MaterialSpec {
  spec: string;
  grade: string;
  size?: string;
  species?: string;
  treatment?: string;
}

export interface ItemContext {
  scope: string;
  wallType?: string;
  level: string;
  sheetRef: string;
  viewRef: string;
  bbox?: [number, number, number, number];
  sourceNotes: string[];
}

export interface EvidenceReference {
  documentId: string;
  pageNumber: number;
  coordinates?: [number, number, number, number];
  description: string;
}

export interface WasteRules {
  studsPct: number;
  platesPct: number;
  sheathingPct: number;
  blockingPct: number;
  fastenersPct: number;
}

export interface TakeoffFlag {
  type: FlagType;
  message: string;
  severity: FlagSeverity;
  sheets: string[];
  resolved: boolean;
}

export type FlagType = 'MISSING_INFO' | 'CONFLICT' | 'ASSUMPTION' | 'LOW_CONFIDENCE' | 'SPEC_UNCLEAR';

export type FlagSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface WallType {
  id: string;
  studSize: string;
  studSpacing: number;
  plateCount: number;
  sheathing: string;
  fireRating?: string;
  description: string;
}

export interface ConstructionStandards {
  studSpacingDefault: number;
  cornerStudCount: number;
  tIntersectionStudCount: number;
  headerBearing: number;
  wasteFactors: WasteRules;
}

// Enrichment system types
export interface EnrichmentData {
  specCandidates: SpecCandidate[];
  scheduleCandidates: ScheduleCandidate[];
  calloutResolutions: CalloutResolution[];
  confidenceBoost: number;
  enrichmentFlags: EnrichmentFlag[];
}

export interface SpecCandidate {
  id: string;
  source: string;
  specification: string;
  confidence: number;
  documentId: string;
  pageNumber: number;
  coordinates?: [number, number, number, number];
}

export interface ScheduleCandidate {
  id: string;
  scheduleType: string;
  items: ScheduleItem[];
  documentId: string;
  pageNumber: number;
  confidence: number;
}

export interface ScheduleItem {
  mark: string;
  description: string;
  size?: string;
  material?: string;
  quantity?: number;
}

export interface CalloutResolution {
  callout: string;
  resolvedTo: string;
  confidence: number;
  sourceDocument: string;
  targetDocument: string;
}

export interface EnrichmentFlag {
  type: EnrichmentFlagType;
  message: string;
  severity: FlagSeverity;
  sheets: string[];
  moduleSource: string;
  resolved: boolean;
}

export type EnrichmentFlagType = 'SPEC_FOUND' | 'SCHEDULE_MATCHED' | 'CALLOUT_RESOLVED' | 'EVIDENCE_ENHANCED' | 'CONFIDENCE_IMPROVED';

export interface EnrichmentContext {
  projectDocuments: ProjectDocument[];
  baselineAnalysis: any;
  constructionStandards: ConstructionStandards;
}