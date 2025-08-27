// Simple test to verify audit functionality
const { getAuditBundle } = require('./src/pipeline/audit/provider');
const { enableAuditTrail } = require('./src/pipeline/featureFlags');

async function testAuditFeature() {
  console.log('Testing audit feature...');
  
  // Test feature flag
  console.log('Feature flag enabled:', enableAuditTrail());
  
  // Test audit bundle retrieval
  try {
    const bundle = await getAuditBundle('test-run-id', 'decision_1');
    console.log('Audit bundle retrieved successfully:', !!bundle);
    
    if (bundle) {
      console.log('Decision topic:', bundle.decision.topic);
      console.log('Number of inferences:', bundle.inferences.length);
      console.log('Number of evidence IDs:', bundle.evidenceIds.length);
      console.log('Number of assumptions:', bundle.assumptions.length);
      console.log('Number of flags:', bundle.flags.length);
    }
  } catch (error) {
    console.error('Error testing audit bundle:', error);
  }
}

testAuditFeature();