// node build.mjs: aquarium.js = the two sprite sheets as one string, then the engine. No packages, no upstream code.
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';

const read = name => readFileSync(join(import.meta.dirname, name), 'utf8').replaceAll('\r\n', '\n');
// the Realistic drawings are another project's renderer's output: its licence travels with them
const licence = read('realistic.LICENSE').replaceAll('*/', '* /');
const js = `/*! Grotto tank. Built by build.mjs from tank.js, meadow.js, sprites.txt, classic.txt and realistic.json.\nRealistic drawings captured from stackedlol/ascii-sharks:\n${licence}*/\n(() => {\n'use strict';\nconst SPRITES = ${JSON.stringify(read('sprites.txt') + read('classic.txt'))};\nconst REAL = ${read('realistic.json').trim()};\nconst VISITORS = ${read('visitors.json').trim()};\nconst LAND = ${read('landscape.json').trim()};\nconst MEADOW = ${read('meadow.json').trim()};\n${read('meadow.js')}${read('tank.js')}})();\n`;
writeFileSync(join(import.meta.dirname, 'aquarium.js'), js);
console.log(`aquarium.js ${Buffer.byteLength(js)} bytes, ${gzipSync(js).length} gzipped`);
