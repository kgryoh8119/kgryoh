import type { Kit } from '../../src/sim/kit/format.ts';
import huts from './huts.ts';
import items from './items.ts';
import region from './region.ts';
import views from './views.ts';

export default { region, items, huts, views } satisfies Kit;
