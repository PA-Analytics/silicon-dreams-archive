export type SubjectId = 'operator' | 'witness' | 'seraph';

export interface SubjectRecord {
  id: SubjectId;
  /** GLB exported from the Blender lineup (see README in this folder). */
  model: string;
  code: string;
  name: string;
  role: string;
  status: string;
  filed: string;
  body: string[];
  /** World X on the lineup floor (same spacing as the Blender scene, metres). */
  x: number;
  height: number;
  /** Horizontal radius used for picking, framing and occlusion fading. */
  radius: number;
  focusY: number;
  distance: number;
  minDistance: number;
}

export const SUBJECTS: SubjectRecord[] = [
  {
    id: 'operator',
    model: '/models/characters/TelephoneOperator.glb',
    code: 'SUBJECT 001',
    name: 'TELEPHONE OPERATOR',
    role: 'Archive Receptionist',
    status: 'ON DUTY — LINE DISCONNECTED',
    filed: '17 SEP 1997',
    body: [
      'An office worker whose head has been replaced by an obsolete wall telephone.',
      'She registers every visitor. She speaks to something on lines that were disconnected years ago, and writes down what it answers.',
      'Do not lift the handset.',
    ],
    x: -1.55,
    height: 1.98,
    radius: 0.45,
    focusY: 1.08,
    distance: 4.3,
    minDistance: 1.0,
  },
  {
    id: 'witness',
    model: '/models/characters/Witness.glb',
    code: 'SUBJECT 002',
    name: 'THE WITNESS',
    role: 'Visitor / Protagonist',
    status: 'PRESENT — EXIT NOT FOUND',
    filed: '17 SEP 1997',
    body: [
      'A seemingly ordinary young man. He entered the archive on his own and became trapped among the unfinished projects.',
      'He is not a hero. He is what curiosity looks like once it has seen too much and has nowhere to put it.',
      'He has not slept. He keeps looking to his left.',
    ],
    x: -0.2,
    height: 1.8,
    radius: 0.45,
    focusY: 1.0,
    distance: 4.0,
    minDistance: 1.0,
  },
  {
    id: 'seraph',
    model: '/models/characters/ArchiveSeraph.glb',
    code: 'SUBJECT 003',
    name: 'ARCHIVE SERAPH',
    role: 'Archival Observer',
    status: 'OBSERVING',
    filed: 'DATE FIELD CORRUPTED',
    body: [
      'An impossible surveillance entity assembled from ancient mechanical rings, obsolete electronics, ocular sensors and administrative relics.',
      'It observes the archive and everything that has been forgotten. The central CRT displays its primary eye.',
      'Its exact purpose remains unknown. It was already here when the building was catalogued.',
    ],
    x: 1.45,
    height: 2.52,
    radius: 1.15,
    focusY: 1.3,
    distance: 6.0,
    minDistance: 1.9,
  },
];
