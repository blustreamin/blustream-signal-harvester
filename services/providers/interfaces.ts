import { Signal, HarvestOptions } from '../../types';

export interface Provider {
  name: string;
  harvest(options: HarvestOptions): Promise<Signal[]>;
}
