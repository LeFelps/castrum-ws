export interface MigrationResult {
  outDir: string;
  count: number;
  trackIds: string[];
}

export function migrateCatapimbasSoundtrack(
  sourceTsPath: string,
  targetDir: string
): Promise<MigrationResult>;
