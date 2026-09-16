import { WorldProfile } from '../engine/WorldProfile';

/** Shared dark atmospheric wash for both destination and aircraft cards. */
export const atmosphereBackground = (world: WorldProfile) =>
  `radial-gradient(ellipse at 60% 55%, ${world.sky.horizon}55, transparent 65%), radial-gradient(ellipse at 35% 35%, ${world.sky.middle}66, transparent 70%), linear-gradient(145deg, #080d14, ${world.sky.zenith}88)`;
