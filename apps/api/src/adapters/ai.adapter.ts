export interface GenerateSubtasksInput {
  workspaceId: string;
  taskTitle: string;
  notes?: string;
  maxSubtasks?: number;
  language?: string; // Defaults to "en"
}

export interface GeneratedSubtask {
  title: string;
}

export interface ClassifyGroceryItemInput {
  workspaceId: string;
  itemName: string;
  availableAisles?: string[];
  language?: string; // Defaults to "en"
}

export interface ClassifiedGroceryItem {
  aisle: string;
  confidence?: number; // 0..1
}

export interface GenerateListInput {
  workspaceId: string;
  prompt: string;
  kind?: "tasks" | "grocery" | "board";
  maxItems?: number;
  language?: string; // Defaults to "en"
}

export interface GeneratedList {
  name: string;
  items: string[];
}

export interface AiProvider {
  generateSubtasks(input: GenerateSubtasksInput): Promise<GeneratedSubtask[]>;
  classifyGroceryItem(input: ClassifyGroceryItemInput): Promise<ClassifiedGroceryItem>;
  generateList(input: GenerateListInput): Promise<GeneratedList>;
}
