/**
 * Utility functions for converting raw material specifications into human-readable names
 */

/**
 * Converts a raw material specification string into a human-readable format
 * Examples:
 * - "STUDS_2X4_16OC" → "Studs 2x4 16\" OC"
 * - "PLYWOOD_3/4_4X8" → "Plywood 3/4\" 4'x8'"
 * - "NAILS_16D_COMMON" → "Nails 16d Common"
 * - "OSB_7/16_4X8" → "OSB 7/16\" 4'x8'"
 */
export function humanizeMaterialName(rawSpec: string): string {
  if (!rawSpec || typeof rawSpec !== 'string') {
    return rawSpec || '';
  }

  // Handle common patterns
  const spec = rawSpec.trim();
  
  // Convert underscores and hyphens to spaces
  let humanized = spec.replace(/[_-]/g, ' ');
  
  // Handle specific material patterns
  humanized = humanized
    // Studs and framing
    .replace(/\bSTUDS?\b/gi, 'Studs')
    .replace(/\bPLATES?\b/gi, 'Plates')
    .replace(/\bHEADERS?\b/gi, 'Headers')
    .replace(/\bJOISTS?\b/gi, 'Joists')
    .replace(/\bRAFTERS?\b/gi, 'Rafters')
    .replace(/\bBEAMS?\b/gi, 'Beams')
    .replace(/\bPOSTS?\b/gi, 'Posts')
    .replace(/\bCOLUMNS?\b/gi, 'Columns')
    
    // Sheathing materials
    .replace(/\bPLYWOOD\b/gi, 'Plywood')
    .replace(/\bOSB\b/gi, 'OSB')
    .replace(/\bSHEATHING\b/gi, 'Sheathing')
    .replace(/\bDRYWALL\b/gi, 'Drywall')
    .replace(/\bGYPSUM\b/gi, 'Gypsum')
    
    // Fasteners
    .replace(/\bNAILS?\b/gi, 'Nails')
    .replace(/\bSCREWS?\b/gi, 'Screws')
    .replace(/\bFASTENERS?\b/gi, 'Fasteners')
    .replace(/\bBOLTS?\b/gi, 'Bolts')
    .replace(/\bANCHORS?\b/gi, 'Anchors')
    
    // Connectors
    .replace(/\bCONNECTORS?\b/gi, 'Connectors')
    .replace(/\bHANGERS?\b/gi, 'Hangers')
    .replace(/\bSTRAPS?\b/gi, 'Straps')
    .replace(/\bTIES?\b/gi, 'Ties')
    .replace(/\bBRACKETS?\b/gi, 'Brackets')
    .replace(/\bCLIPS?\b/gi, 'Clips')
    
    // Blocking and firestopping
    .replace(/\bBLOCKING\b/gi, 'Blocking')
    .replace(/\bFIRESTOPPING\b/gi, 'Firestopping')
    .replace(/\bBACKING\b/gi, 'Backing')
    
    // Engineered lumber
    .replace(/\bLVL\b/gi, 'LVL')
    .replace(/\bPSL\b/gi, 'PSL')
    .replace(/\bGLULAM\b/gi, 'Glulam')
    .replace(/\bI-JOIST\b/gi, 'I-Joist')
    
    // Species
    .replace(/\bSPF\b/gi, 'SPF')
    .replace(/\bDF\b/gi, 'Douglas Fir')
    .replace(/\bSYP\b/gi, 'Southern Yellow Pine')
    .replace(/\bHEMLOCK\b/gi, 'Hemlock')
    .replace(/\bCEDAR\b/gi, 'Cedar')
    
    // Grades
    .replace(/\bSTUD\b/gi, 'Stud')
    .replace(/\bSEL\b/gi, 'Select')
    .replace(/\bSTRUCT\b/gi, 'Structural')
    .replace(/\bSTD\b/gi, 'Standard')
    .replace(/\bCOMMON\b/gi, 'Common')
    .replace(/\bNO\s*1\b/gi, 'No. 1')
    .replace(/\bNO\s*2\b/gi, 'No. 2')
    .replace(/\bNO\s*3\b/gi, 'No. 3')
    
    // Treatments
    .replace(/\bPT\b/gi, 'Pressure Treated')
    .replace(/\bFIRE\s*RETARDANT\b/gi, 'Fire Retardant')
    .replace(/\bMOISTURE\s*RESISTANT\b/gi, 'Moisture Resistant')
    
    // Dimensions and spacing
    .replace(/\b(\d+)X(\d+)\b/gi, '$1x$2')
    .replace(/\b(\d+)OC\b/gi, '$1" OC')
    .replace(/\b(\d+)FT\b/gi, "$1'")
    .replace(/\b(\d+)IN\b/gi, '$1"')
    .replace(/\b(\d+)\/(\d+)\b/gi, '$1/$2"')
    
    // Common abbreviations
    .replace(/\bLF\b/gi, 'Linear Feet')
    .replace(/\bSF\b/gi, 'Square Feet')
    .replace(/\bBF\b/gi, 'Board Feet')
    .replace(/\bEA\b/gi, 'Each')
    .replace(/\bLBS\b/gi, 'Pounds')
    .replace(/\bPCS\b/gi, 'Pieces')
    
    // Special characters and formatting
    .replace(/\s+/g, ' ') // Multiple spaces to single space
    .trim();

  // Capitalize first letter of each word
  humanized = humanized.replace(/\w\S*/g, (word) => {
    // Don't capitalize common abbreviations
    if (['OC', 'SPF', 'DF', 'SYP', 'LVL', 'PSL', 'OSB', 'PT'].includes(word.toUpperCase())) {
      return word.toUpperCase();
    }
    // Don't capitalize dimensions like "2x4", "3/4"
    if (/^\d+[x\/]\d+$/.test(word)) {
      return word;
    }
    // Don't capitalize measurements like "16\"", "8'"
    if (/^\d+["']$/.test(word)) {
      return word;
    }
    // Capitalize everything else
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  });

  return humanized;
}

/**
 * Converts a material specification to a shorter, more readable format
 * Useful for display in limited space
 */
export function getShortMaterialName(rawSpec: string): string {
  const humanized = humanizeMaterialName(rawSpec);
  
  // Extract key components for short name
  const parts = humanized.split(' ');
  
  // Look for dimension patterns first
  const dimensionMatch = humanized.match(/(\d+[x\/]\d+)/);
  if (dimensionMatch) {
    const dimension = dimensionMatch[1];
    const materialType = parts.find(part => 
      ['Studs', 'Plates', 'Headers', 'Joists', 'Rafters', 'Beams', 'Plywood', 'OSB'].includes(part)
    );
    
    if (materialType) {
      return `${materialType} ${dimension}`;
    }
  }
  
  // Look for spacing patterns
  const spacingMatch = humanized.match(/(\d+") OC/);
  if (spacingMatch) {
    const spacing = spacingMatch[1];
    const materialType = parts.find(part => 
      ['Studs', 'Joists', 'Rafters'].includes(part)
    );
    
    if (materialType) {
      return `${materialType} ${spacing} OC`;
    }
  }
  
  // Fallback to first few meaningful words
  const meaningfulParts = parts.filter(part => 
    !['Each', 'Pieces', 'Pounds', 'Linear', 'Square', 'Board'].includes(part)
  );
  
  return meaningfulParts.slice(0, 3).join(' ');
}

/**
 * Gets a material category for grouping purposes
 */
export function getMaterialCategory(rawSpec: string): string {
  const spec = rawSpec.toLowerCase();
  
  if (spec.includes('stud') || spec.includes('plate') || spec.includes('header') || 
      spec.includes('joist') || spec.includes('rafter') || spec.includes('beam')) {
    return 'Framing';
  }
  
  if (spec.includes('plywood') || spec.includes('osb') || spec.includes('sheathing') || 
      spec.includes('drywall') || spec.includes('gypsum')) {
    return 'Sheathing';
  }
  
  if (spec.includes('nail') || spec.includes('screw') || spec.includes('fastener') || 
      spec.includes('bolt')) {
    return 'Fasteners';
  }
  
  if (spec.includes('connector') || spec.includes('hanger') || spec.includes('strap') || 
      spec.includes('tie') || spec.includes('bracket') || spec.includes('clip')) {
    return 'Connectors';
  }
  
  if (spec.includes('blocking') || spec.includes('firestopping') || spec.includes('backing')) {
    return 'Blocking';
  }
  
  return 'Other';
}
