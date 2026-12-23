import raw from 'virtual:th4-class-info';
import type { ClassInfo } from '../types';

/** Per-subclass overview (31 entries, aligned with CLASSES). Loaded with the classes page. */
export const CLASS_INFO: ClassInfo[] = ((raw.classInfo as ClassInfo[]) ?? []).slice().sort((a, b) => a.n - b.n);
