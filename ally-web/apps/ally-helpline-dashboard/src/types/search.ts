export interface Resource {
  id: string;
  heading: string;
  content: string;
  category: string;
  tags: string[];
  score: number;
}

export interface GetSearchResultsRequest {
  query: string;
  limit?: number;
  excludedIds?: string[];
  filters?: {
    category?: string;
    tags?: string[];
  };
  sortBy?: string;
  sortOrder?: string;
}

export interface GetSearchResultsResponse {
  documents: Resource[];
  categories: { [key: string]: number };
  total: number;
  limit: number;
}
