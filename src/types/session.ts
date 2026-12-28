import type { CombatMechState } from './combat';
import type { MechRecord } from './mech';

export interface LiveRoomState {
  roomCode: string; // e.g. "BT-4829"
  createdAt: number;
  updatedAt: number;
  teamAName: string;
  teamBName: string;
  hideOpponentInternals: boolean;
  mechs: CombatMechState[];
}

export interface SharePayloadV1 {
  v: 1;
  teamAName: string;
  teamBName: string;
  /** References to catalog mechs OR embedded custom MechRecords */
  units: Array<{
    team: 'A' | 'B';
    mechId: string;
    gunnery: number;
    piloting: number;
    pilotName?: string;
    customMech?: MechRecord;
  }>;
}

export interface FirebaseConfigSettings {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}
