/**
 * Demo script showing examples of material name humanization
 * Run this with: npx ts-node src/utils/materialNameDemo.ts
 */

import { humanizeMaterialName, getShortMaterialName, getMaterialCategory } from './materialNameUtils';

// Example material specifications
const examples = [
  'STUDS_2X4_16OC',
  'PLYWOOD_3/4_4X8',
  'NAILS_16D_COMMON',
  'OSB_7/16_4X8',
  'STUDS_2X6_24OC',
  'PLATES_2X4_TOP',
  'HEADERS_2X10_LVL',
  'JOISTS_2X8_16OC',
  'STUDS_2X4_8FT_SPF_STUD',
  'PLYWOOD_1/2_4X8_DF_SEL',
  'STUDS_2X4_8FT_PT',
  'PLATES_2X6_FIRE_RETARDANT',
  'NAILS_16D_COMMON_GALV',
  'JOIST_HANGERS_2X8_LOAD_RATING',
  'HURRICANE_TIES_2X4',
  'BLOCKING_2X4_FIRESTOPPING',
  'SHEATHING_1/2_4X8_OSB',
  'FASTENERS_8D_COMMON_NAILS',
  'CONNECTORS_ANGLE_BRACKETS',
  'BEAMS_2X12_GLULAM_20FT'
];

console.log('Material Name Humanization Examples\n');
console.log('=' .repeat(60));

examples.forEach(example => {
  const humanized = humanizeMaterialName(example);
  const short = getShortMaterialName(example);
  const category = getMaterialCategory(example);
  
  console.log(`Raw: ${example}`);
  console.log(`Humanized: ${humanized}`);
  console.log(`Short: ${short}`);
  console.log(`Category: ${category}`);
  console.log('-'.repeat(40));
});

console.log('\nBenefits of Humanized Names:');
console.log('✅ More readable for users');
console.log('✅ Better search functionality');
console.log('✅ Improved export readability');
console.log('✅ Consistent formatting across the app');
console.log('✅ Professional appearance in reports');
