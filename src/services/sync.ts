import { invoke } from '@tauri-apps/api/core';
export interface BluetoothDevice {
  address: string;
  name: string;
}
export interface SyncStatus {
  enabled: boolean;
  code: string | null;
  peer: BluetoothDevice | null;
  error: string | null;
}
export interface SyncVersion {
  id: string;
  date: string;
  title: string;
  body: string;
  updated_at: string;
  parents: string[];
  tags?: string[];
}
export const syncApi = {
  status: () => invoke<SyncStatus>('bt_status'),
  enable: () => invoke<void>('bt_enable'),
  disable: () => invoke<void>('bt_disable'),
  devices: () => invoke<BluetoothDevice[]>('bt_devices'),
  pair: (device: BluetoothDevice, code: string) => invoke<void>('bt_pair', { ...device, code }),
  forget: () => invoke<void>('bt_forget'),
  exchange: () => invoke<void>('bt_sync'),
  conflicts: () => invoke<SyncVersion[]>('sync_conflicts'),
};
