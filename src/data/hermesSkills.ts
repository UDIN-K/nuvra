import type { HermesSkill } from '../types/chat';
import { AGENT_AND_CODING_SKILLS } from './skills/agentAndCodingSkills';
import { DEVOPS_AND_SECURITY_SKILLS } from './skills/devopsAndSecuritySkills';
import { NVIDIA_AND_MLOPS_SKILLS } from './skills/nvidiaAndMlopsSkills';
import { FINANCE_MEMORY_RESEARCH_SKILLS } from './skills/financeMemoryResearchSkills';

export const HERMES_MARKETPLACE_URL = 'https://hermesagent.com/marketplace?kind=skills';

export const DEFAULT_INSTALLED_SKILL_IDS: string[] = [
  'ethos-explore',
  'hermes-security',
  'dynamic-workflow',
  'grill-me',
  'dcf-model',
  'docker-management',
];

export const HERMES_MARKETPLACE_SKILLS: HermesSkill[] = [
  ...AGENT_AND_CODING_SKILLS,
  ...DEVOPS_AND_SECURITY_SKILLS,
  ...NVIDIA_AND_MLOPS_SKILLS,
  ...FINANCE_MEMORY_RESEARCH_SKILLS,
];
