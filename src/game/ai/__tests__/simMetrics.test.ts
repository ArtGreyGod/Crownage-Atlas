import { describe, it, expect } from 'vitest';
import { runHeadlessSimulation } from '../simRunner';

describe('Headless AI Simulation Guarantees', () => {
  it('reproduces deterministically with the same seed and produces zero unwarned attacks', () => {
    const reportA = runHeadlessSimulation({
      mapId: 'iberian_strait',
      difficultyId: 'lord',
      seed: 202,
      simSeconds: 1100,
      playerMode: 'expand',
    });
    const reportB = runHeadlessSimulation({
      mapId: 'iberian_strait',
      difficultyId: 'lord',
      seed: 202,
      simSeconds: 1100,
      playerMode: 'expand',
    });

    expect(reportA.unwarnedAttacksOnPlayer).toBe(0);
    expect(reportA.warnedAttacksOnPlayer).toBe(reportB.warnedAttacksOnPlayer);
    expect(reportA.aiVsAiWars).toBe(reportB.aiVsAiWars);
    expect(reportA.aiVsAiAlliances).toBe(reportB.aiVsAiAlliances);
    expect(reportA.aiVsAiPeaces).toBe(reportB.aiVsAiPeaces);
    expect(reportA.avgRealmsAtWarWithPlayer).toBeLessThanOrEqual(2.5);
    expect(reportA.aiVsAiWars + reportA.aiVsAiAlliances).toBeGreaterThan(0);
  }, 25_000);
});
