import { describe, expect, it } from 'vitest';
import { clickRowLabel, clickSourceLabel, countryName, placeLabel } from './clickContext';

describe('campaign click labels', () => {
  it('names countries from their codes', () => {
    expect(countryName('IN')).toBe('India');
    expect(countryName('AE')).toBe('United Arab Emirates');
    expect(countryName(null)).toBeNull();
  });

  it('shows sources, with the website for other sites', () => {
    expect(clickSourceLabel('instagram', 'l.instagram.com')).toBe('Instagram');
    expect(clickSourceLabel('other_website', 'teablog.in')).toBe('Other website (teablog.in)');
    expect(clickSourceLabel(null)).toBeNull();
  });

  it('builds places and breakdown labels', () => {
    expect(placeLabel('Kochi', 'Kerala', 'IN')).toBe('Kochi, Kerala, India');
    expect(placeLabel('Dubai', 'Dubai', 'AE')).toBe('Dubai, United Arab Emirates');
    expect(placeLabel(null, null, null)).toBeNull();
    expect(clickRowLabel('city', 'Kochi|Kerala|IN', 'Kochi, Kerala, IN')).toBe('Kochi, Kerala, India');
    expect(clickRowLabel('country', 'IN', 'IN')).toBe('India');
    expect(clickRowLabel('device', 'ios', 'ios')).toBe('iPhone / iPad');
    expect(clickRowLabel('country', null, '(unknown)')).toBe('Unknown');
  });
});
