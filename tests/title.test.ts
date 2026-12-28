import { describe, expect, it } from 'vitest';
import { headline, titleCase } from '../src/ui/title';

describe('title case', () => {
  it.each([
    ['Play what\'s asked', 'Play What\'s Asked'],
    ['Next: a riff on one string', 'Next: A Riff on One String'],
    ['Which input is the guitar on?', 'Which Input Is the Guitar On?'],
    ['Pick on every click', 'Pick on Every Click'],
    ['5 Palm mute (optional)', '5 Palm Mute (Optional)'],
    ['Hammer-ons and pull-offs', 'Hammer-Ons and Pull-Offs'],
    ['p-i-m-a on open strings', 'p-i-m-a on Open Strings'],
    ['0 of 12 passed', '0 of 12 Passed'],
    ['Add my own song (Guitar Pro, MusicXML)', 'Add My Own Song (Guitar Pro, MusicXML)'],
    ['Take Em to the Chord Doctor', 'Take Em to the Chord Doctor'],
    ['Go on', 'Go On'],
    ['103 ms after you picked it', '103 ms After You Picked It'],
    ['Low E string: open, 3, 5, 7, 12', 'Low E String: Open, 3, 5, 7, 12'],
    ['A riff on one string', 'A Riff on One String'],
    ['Für Elise', 'Für Elise'],
  ])('%s', (from, to) => expect(titleCase(from)).toBe(to));

  it('turns a sentence into a headline', () => {
    expect(headline('Your G string isn\'t ringing.')).toBe('Your G String Isn\'t Ringing');
    expect(headline('Your bass is steady, but the melody is getting buried.')).toBe('Your Bass Is Steady, but the Melody Is Getting Buried');
    expect(headline('Listening…')).toBe('Listening…');
    expect(headline('Clean. Up to 65 %.')).toBe('Clean. Up to 65 %');
  });

  it('leaves the edges of a half sentence alone', () => {
    expect(titleCase('drill the ', { last: false })).toBe('Drill the ');
    expect(titleCase(' to the Chord Doctor', { first: false })).toBe(' to the Chord Doctor');
  });
});
