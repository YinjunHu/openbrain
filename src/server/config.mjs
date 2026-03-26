// Server-side config — persists to openbrain.config.json at project root
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';

const CONFIG_FILE = resolve(import.meta.dirname, '../../openbrain.config.json');
const DEFAULT_DATA_DIR = resolve(import.meta.dirname, '../../data');

function readConfig() {
  if (!existsSync(CONFIG_FILE)) return {};
  try {
    return JSON.parse(readFileSync(CONFIG_FILE, 'utf-8'));
  } catch {
    return {};
  }
}

function writeConfig(cfg) {
  writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf-8');
}

export function getDataDir() {
  const cfg = readConfig();
  return cfg.dataDir || DEFAULT_DATA_DIR;
}

export function setDataDir(newPath) {
  const cfg = readConfig();
  cfg.dataDir = newPath;
  writeConfig(cfg);
}

export function getDefaultDataDir() {
  return DEFAULT_DATA_DIR;
}
