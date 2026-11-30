export type BoardGame = {
  id: string;
  title: string | null;
  filename: string;
  coverUrl: string | null;
};

export type BoardTier = {
  id: string;
  name: string;
  color: string;
  position: number;
  items: BoardGame[];
};

export type BoardSnapshot = {
  tiers: BoardTier[];
  unranked: BoardGame[];
  pictureStats: {
    databaseCount: number;
    filesystemCount: number;
  };
};

export type ExportGame = {
  id: string;
  title: string | null;
  filename: string;
  coverUrl?: string | null;
  createdAt: string;
};

export type ExportTier = {
  id: string;
  name: string;
  position: number;
  color?: string;
};

export type ExportTierItem = {
  id: string;
  gameId: string;
  tierId: string | null;
  position: number;
};

export type TierListExport = {
  version: 1;
  exportedAt: string;
  games: ExportGame[];
  tiers: ExportTier[];
  tierItems: ExportTierItem[];
};
