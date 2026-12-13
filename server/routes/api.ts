        gameTitle: game?.title || 'Deleted Round',
        gameCode: game?.gameCode || '',
        placedPieces: session?.placedPieces ?? 0,
        totalPieces: session?.totalPieces ?? game?.difficulty ?? 9,
        incorrectPlacements: session?.incorrectPlacements ?? 0,
        sessionStatus: session?.status || 'waiting',
        score: result?.score ?? null,
        completionTimeMs: result?.completionTimeMs ?? null,
      };
    });

    res.json({ participants: rows, games });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get(
  '/admin/scoreboard',
  requireAdminAuth,
  requireAdminRole('organizer', 'superadmin'),
  async (req, res) => {
    try {
      const gameId = typeof req.query.gameId === 'string' ? req.query.gameId.trim() : '';
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const { entries, games } = await buildAdminScoreboardEntries({ gameId, status });
      res.json({ entries, games });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  }
);

router.get(
  '/admin/scoreboard/export.csv',
  requireAdminAuth,
  requireAdminRole('organizer', 'superadmin'),
  async (req, res) => {
    try {
      const gameId = typeof req.query.gameId === 'string' ? req.query.gameId.trim() : '';
      const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const { entries } = await buildAdminScoreboardEntries({ gameId, status });

      const headers = [
        'Rank',
        'Participant Name',
        'Participant ID',
        'Game Name',
        'Puzzle Title',
        'Time Taken (s)',
        'Accuracy (%)',
        'Correct Elements',
        'Total Elements',
        'Status',
        'Started At',
        'Completed At',
      ];

      const rows = entries.map((r) => [
        r.rank,
        r.participantName,
        r.participantCode,
        r.gameTitle,
        r.puzzleTitle,
        r.totalTimeSeconds.toFixed(2),
        r.accuracyPercentage,
        r.correctElements,
        r.totalElements,
        r.status,
        r.startedAt,
        r.completedAt,
      ]);

      const csv = [
        headers.map(escapeCsvCell).join(','),
        ...rows.map((row) => row.map(escapeCsvCell).join(',')),
      ].join('\n');

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="puzzle-arena-scoreboard.csv"');
      res.send(csv);
    } catch (err) {
      res.status(500).send((err as Error).message);
    }
  }
);

router.get(
  '/admin/results',
  requireAdminAuth,
  requireAdminRole('organizer', 'superadmin'),
  async (req, res) => {
    try {
      const filterGameId = typeof req.query.gameId === 'string' ? req.query.gameId.trim() : '';
      const [games, puzzles, rawResults] = await Promise.all([
        repo.listGames(),
        repo.listPuzzles(),
        filterGameId ? repo.listResultsByGame(filterGameId) : repo.listAllResults(),
      ]);

      const gameMap = new Map(games.map((g) => [g.id, g]));
      const puzzleMap = new Map(puzzles.map((p) => [p.id, p]));

      const ranked = assignCompetitionRanks(rawResults);

      const results = ranked.map((r) => {
        const game = gameMap.get(r.gameId);
        const puzzle = game ? puzzleMap.get(game.puzzleId) : null;
        return {
          ...r,
          gameTitle: game?.title || 'Round',
          gameCode: game?.gameCode || '',
          puzzleTitle: puzzle?.title || 'IT Puzzle',
          durationSeconds: game?.durationSeconds ?? Math.round(r.completionTimeMs / 1000),
        };
      });

      res.json({ results, games });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  }
);

router.get(
  '/admin/results/export.csv',
  requireAdminAuth,
  requireAdminRole('organizer', 'superadmin'),
  async (req, res) => {
    try {
      const filterGameId = typeof req.query.gameId === 'string' ? req.query.gameId.trim() : '';
      const [games, rawResults] = await Promise.all([
        repo.listGames(),
        filterGameId ? repo.listResultsByGame(filterGameId) : repo.listAllResults(),
      ]);
      const gameMap = new Map(games.map((g) => [g.id, g]));
      const ranked = assignCompetitionRanks(rawResults);

      const headers = [
        'Rank',
        'Participant Name',
        'Participant ID',
        'Game Name',
        'Game Code',
        'Accuracy (%)',
        'Completion Time (s)',
        'Correct Elements',
        'Total Elements',
        'Score',
        'Incorrect Placements',
        'Status',
        'Submitted At',
      ];

      const rows = ranked.map((r) => {
        const g = gameMap.get(r.gameId);
        return [
          r.rank,
          r.participantName,
          r.participantCode,
