import fixture from './test.json' with { type: 'json' };

export const createSeed = () => structuredClone(fixture);
