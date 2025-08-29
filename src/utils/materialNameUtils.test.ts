import { humanizeMaterialName, getShortMaterialName, getMaterialCategory } from './materialNameUtils';

describe('Material Name Utils', () => {
  describe('humanizeMaterialName', () => {
    it('should convert raw material strings to human-readable format', () => {
      expect(humanizeMaterialName('STUDS_2X4_16OC')).toBe('Studs 2x4 16" OC');
      expect(humanizeMaterialName('PLYWOOD_3/4_4X8')).toBe('Plywood 3/4" 4\'x8\'');
      expect(humanizeMaterialName('NAILS_16D_COMMON')).toBe('Nails 16d Common');
      expect(humanizeMaterialName('OSB_7/16_4X8')).toBe('OSB 7/16" 4\'x8\'');
    });

    it('should handle various material types', () => {
      expect(humanizeMaterialName('STUDS_2X6_24OC')).toBe('Studs 2x6 24" OC');
      expect(humanizeMaterialName('PLATES_2X4_TOP')).toBe('Plates 2x4 Top');
      expect(humanizeMaterialName('HEADERS_2X10_LVL')).toBe('Headers 2x10 LVL');
      expect(humanizeMaterialName('JOISTS_2X8_16OC')).toBe('Joists 2x8 16" OC');
    });

    it('should handle species and grades', () => {
      expect(humanizeMaterialName('STUDS_2X4_8FT_SPF_STUD')).toBe('Studs 2x4 8\' SPF Stud');
      expect(humanizeMaterialName('PLYWOOD_1/2_4X8_DF_SEL')).toBe('Plywood 1/2" 4\'x8\' DF Select');
    });

    it('should handle treatments', () => {
      expect(humanizeMaterialName('STUDS_2X4_8FT_PT')).toBe('Studs 2x4 8\' PT');
      expect(humanizeMaterialName('PLATES_2X6_FIRE_RETARDANT')).toBe('Plates 2x6 Fire Retardant');
    });

    it('should handle fasteners and connectors', () => {
      expect(humanizeMaterialName('NAILS_16D_COMMON_GALV')).toBe('Nails 16d Common Galv');
      expect(humanizeMaterialName('JOIST_HANGERS_2X8_LOAD_RATING')).toBe('Joist Hangers 2x8 Load Rating');
      expect(humanizeMaterialName('HURRICANE_TIES_2X4')).toBe('Hurricane Ties 2x4');
    });

    it('should handle edge cases', () => {
      expect(humanizeMaterialName('')).toBe('');
      expect(humanizeMaterialName('   ')).toBe('');
      expect(humanizeMaterialName('SIMPLE_SPEC')).toBe('Simple Spec');
      expect(humanizeMaterialName('mixed_case_SPEC')).toBe('Mixed Case Spec');
    });
  });

  describe('getShortMaterialName', () => {
    it('should return shorter, more readable names', () => {
      expect(getShortMaterialName('STUDS_2X4_16OC')).toBe('Studs 2x4');
      expect(getShortMaterialName('PLYWOOD_3/4_4X8')).toBe('Plywood 3/4"');
      expect(getShortMaterialName('JOISTS_2X8_16OC_8FT_SPAN')).toBe('Joists 2x8');
    });

    it('should handle spacing patterns', () => {
      expect(getShortMaterialName('STUDS_2X4_24OC')).toBe('Studs 24" OC');
      expect(getShortMaterialName('JOISTS_2X10_19_2OC')).toBe('Joists 19.2" OC');
    });
  });

  describe('getMaterialCategory', () => {
    it('should correctly categorize materials', () => {
      expect(getMaterialCategory('STUDS_2X4')).toBe('Framing');
      expect(getMaterialCategory('PLYWOOD_3/4')).toBe('Sheathing');
      expect(getMaterialCategory('NAILS_16D')).toBe('Fasteners');
      expect(getMaterialCategory('JOIST_HANGERS')).toBe('Connectors');
      expect(getMaterialCategory('BLOCKING_2X4')).toBe('Blocking');
      expect(getMaterialCategory('UNKNOWN_SPEC')).toBe('Other');
    });
  });
});
