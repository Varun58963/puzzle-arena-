import { repo } from './repository.ts';

const BUILTIN_PUZZLES = [
  {
    title: 'Python Geometric Emblem',
    category: 'Programming Language',
    imageUrl: '/src/assets/images/logo_python_style_1795068156696.jpg',
    storageProvider: 'builtin' as const,
    defaultDifficulty: 9 as const,
    rows: 3,
    columns: 3,
    defaultDurationSeconds: 60,
  },
  {
    title: 'IDE Prism Mark',
    category: 'Developer Tool',
    imageUrl: '/src/assets/images/logo_vscode_style_1795068156303.jpg',
    storageProvider: 'builtin' as const,
    defaultDifficulty: 16 as const,
    rows: 4,
    columns: 4,
    defaultDurationSeconds: 90,
  },
  {
    title: 'Cloud Core Orbital',
    category: 'Software Engineering',
    imageUrl: '/src/assets/images/logo_cloud_core_1795068156080.jpg',
    storageProvider: 'builtin' as const,
    defaultDifficulty: 9 as const,
    rows: 3,
    columns: 3,
    defaultDurationSeconds: 60,
  },
];

export async function seedInitialPuzzlesIfEmpty(): Promise<void> {
  const existing = await repo.listPuzzles();
  if (existing.length > 0) return;

  for (const item of BUILTIN_PUZZLES) {
    await repo.createPuzzle({
      ...item,
      imagePublicId: '',
      createdBy: null,
    });
  }
  console.log('[Seed] Added 3 built-in IT competition puzzles.');
}
