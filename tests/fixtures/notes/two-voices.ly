% Our own exercise. Heads with two stems, a sextuplet, numbers of fingers, rests outside the staff, a pickup, a grace note and a short last bar.
\version "2.24.0"
\header { tagline = ##f }
\paper { indent = 0 paper-width = 190\mm paper-height = 48\mm }
global = { \key f \major \time 3/4 \partial 4 }
up = \relative c' { \global \voiceOne
  a8-3 c-1 |
  <<{ f,16 a c f c a-3 f a c f c a }>> |
  d,8[ a' f' a, d a] |
  r8 a-3 e'-4 a, cis a |
  \override TupletBracket.bracket-visibility = ##f
  \tuplet 6/4 { f'16 e d c bes a } g8. a16 bes8 a |
  \acciaccatura g8 f4 r \bar "|."
}
down = \relative c { \global \voiceTwo
  r4 |
  f4 f f |
  d2 r4 |
  a4 r8 a a4 |
  bes4 c c |
  f,4 r
}
\score { \new Staff << \clef "treble_8" \new Voice \up \new Voice \down >> \layout { } }
\score { \new Staff << \clef "treble_8" \new Voice \up \new Voice \down >> \midi { \tempo 4 = 90 } }
