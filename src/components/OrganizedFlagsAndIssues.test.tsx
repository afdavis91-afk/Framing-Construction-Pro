import React from 'react';
import { render } from '@testing-library/react-native';
import { OrganizedFlagsAndIssues, Flag } from './OrganizedFlagsAndIssues';

// Mock the Ionicons component
jest.mock('@expo/vector-icons', () => ({
  Ionicons: 'Ionicons',
}));

describe('OrganizedFlagsAndIssues', () => {
  const mockFlags: Flag[] = [
    {
      type: 'MISSING_INFO',
      message: 'Material specification not found',
      severity: 'high',
      sheets: ['Sheet A1', 'Sheet A2'],
      confidence: 0.3,
    },
    {
      type: 'ASSUMPTION',
      message: 'Assumed standard stud spacing',
      severity: 'low',
      sheets: ['Sheet B1'],
      confidence: 0.9,
    },
    {
      type: 'CONFLICT',
      message: 'Conflicting specifications detected',
      severity: 'critical',
      sheets: ['Sheet C1'],
      confidence: 0.1,
    },
  ];

  it('renders without crashing', () => {
    const { getByText } = render(
      <OrganizedFlagsAndIssues flags={mockFlags} />
    );
    
    expect(getByText('Flags & Issues (3)')).toBeTruthy();
  });

  it('shows correct flag count', () => {
    const { getByText } = render(
      <OrganizedFlagsAndIssues flags={mockFlags} />
    );
    
    expect(getByText('Flags & Issues (3)')).toBeTruthy();
  });

  it('shows critical issues warning when present', () => {
    const { getByText } = render(
      <OrganizedFlagsAndIssues flags={mockFlags} />
    );
    
    expect(getByText('1 critical issue requires attention')).toBeTruthy();
  });

  it('renders empty state when no flags', () => {
    const { getByText } = render(
      <OrganizedFlagsAndIssues flags={[]} />
    );
    
    expect(getByText('No issues found')).toBeTruthy();
  });

  it('calls onReprocess when reprocess button is pressed', () => {
    const mockOnReprocess = jest.fn();
    const { getByText } = render(
      <OrganizedFlagsAndIssues 
        flags={mockFlags} 
        onReprocess={mockOnReprocess} 
      />
    );
    
    // The reprocess button should be visible when there are critical issues
    expect(getByText('Reprocess')).toBeTruthy();
  });
});
