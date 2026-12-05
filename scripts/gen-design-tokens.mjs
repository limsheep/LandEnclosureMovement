import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'design', 'tokens', '2.2.json');
const target = path.join(root, 'code', 'harmony', 'entry', 'src', 'main', 'ets', 'common', 'DesignTokens.ets');
const tokens = JSON.parse(fs.readFileSync(source, 'utf8'));

const camel = (name) => name.charAt(0).toUpperCase() + name.slice(1);
const snake = (name) => name.replace(/[A-Z]/g, (m) => '_' + m).toUpperCase();

const typeLines = tokens.typography.map((t) =>
  `  static readonly ${snake(t.role)}: TypeSpec = new TypeSpec(${t.size}, ${t.lineHeight}, ${t.weight}, ${t.tracking});`
).join('\n');
const typeCases = tokens.typography.map((t) =>
  `    if (role === '${t.role}') {\n      return TypeScale.${snake(t.role)};\n    }`
).join('\n');
const spaceLines = Object.entries(tokens.spacing).map(([k, v]) =>
  `  static readonly ${snake(k)}: number = ${v};`
).join('\n');
const layoutLines = Object.entries(tokens.layout).map(([k, v]) =>
  `  static readonly ${snake(k)}: number = ${v};`
).join('\n');
const radiusLines = Object.entries(tokens.radius).map(([k, v]) =>
  `  static readonly ${snake(k)}: number = ${v};`
).join('\n');
const elevationLines = tokens.elevation.map((e) =>
  `  static readonly E${e.level}_Y: number = ${e.y};\n` +
  `  static readonly E${e.level}_BLUR: number = ${e.blur};\n` +
  `  static readonly E${e.level}_ALPHA: number = ${e.alpha};`
).join('\n');
const durationLines = Object.entries(tokens.motion.duration).map(([k, v]) =>
  `  static readonly ${snake(k)}: number = ${v};`
).join('\n');

const content = `// GENERATED FILE. DO NOT EDIT.
// Source: design/tokens/2.2.json
// Regenerate: node scripts/gen-design-tokens.mjs
// 2.2 精工：字阶、间距、圆角、阴影、动效、图标与布局 token。

export class TypeSpec {
  size: number = 16;
  lineHeight: number = 26;
  weight: number = 400;
  tracking: number = 0;

  constructor(size: number, lineHeight: number, weight: number, tracking: number) {
    this.size = size;
    this.lineHeight = lineHeight;
    this.weight = weight;
    this.tracking = tracking;
  }
}

export class TypeScale {
${typeLines}

  static of(role: string): TypeSpec {
${typeCases}
    return TypeScale.BODY;
  }
}

export class Space22 {
${spaceLines}
}

export class Layout22 {
${layoutLines}
}

export class Radius22 {
${radiusLines}
}

export class Elevation22 {
${elevationLines}
}

export class Motion22 {
${durationLines}

  static readonly PRESS_RESPONSE: number = ${tokens.motion.press.response};
  static readonly PRESS_DAMPING: number = ${tokens.motion.press.damping};
  static readonly PRESS_SCALE: number = ${tokens.motion.press.scale};
  static readonly TOGGLE_RESPONSE: number = ${tokens.motion.toggle.response};
  static readonly TOGGLE_DAMPING: number = ${tokens.motion.toggle.damping};
  static readonly TOGGLE_STRETCH: number = ${tokens.motion.toggle.stretch};
  static readonly TOGGLE_SQUEEZE: number = ${tokens.motion.toggle.squeeze};
  static readonly GENTLE_RESPONSE: number = ${tokens.motion.gentle.response};
  static readonly GENTLE_DAMPING: number = ${tokens.motion.gentle.damping};
  static readonly STAGGER: number = ${tokens.motion.stagger};
  static readonly EXIT_RATIO: number = ${tokens.motion.exitRatio};
  static readonly MAX_CONCURRENT: number = ${tokens.motion.maxConcurrent};
}

export class Icon22 {
  static readonly GRID: number = ${tokens.icons.grid};
  static readonly STROKE: number = ${tokens.icons.stroke};
}
`;

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, content, 'utf8');
console.log(`generated ${path.relative(root, target)} (${tokens.typography.length} type roles, ${Object.keys(tokens.spacing).length} spaces)`);
