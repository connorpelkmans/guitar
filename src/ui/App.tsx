import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { actions, useApp } from '../app/state';
import { PATHS } from '../coach/lessons';
import { Button } from './bits';
import { Neck } from './Neck';
import { go, useRoute } from './route';
import { AddSong } from './screens/AddSong';
import { Calibrate } from './screens/Calibrate';
import { Debug } from './screens/Debug';
import { Doctor } from './screens/Doctor';
import { Echo } from './screens/Echo';
import { Home } from './screens/Home';
import { Lesson } from './screens/Lesson';
import { Path } from './screens/Path';
import { Play } from './screens/Play';
import { Pop } from './screens/Pop';
import { RecordingScreen } from './screens/Recording';
import { Setup } from './screens/Setup';
import { TestLab } from './screens/TestLab';
import { Tuner } from './screens/Tuner';
import { Shell, useAutoStart } from './Shell';
import { Tone } from './tone/Tone';

const Guitars = lazy(() => import('./stage3d/Guitars'));

function Welcome(): ReactNode {
  return (
    <main className="welcome">
      <div className="words">
        <h1>Play. I’ll Listen.</h1>
        <p className="big soft">FretCoach hears your electric guitar through your audio interface, tells you which string isn’t ringing, and helps you fix it. Nothing leaves this computer.</p>
        <div className="row">
          <Button kind="main" onClick={() => go('/setup')}>Connect My Guitar</Button>
          <Button onClick={() => void actions.updateSettings({ input: { kind: 'sim', deviceId: 'sim', label: 'Simulated Guitar', channel: 0 } }).then(actions.startInput).then(() => go('/'))}>Look Around With a Simulated Guitar</Button>
        </div>
      </div>
      <Neck />
    </main>
  );
}

function Screen(): ReactNode {
  const [page, arg] = useRoute();
  const app = useApp();
  if (!app.loaded) return <main className="screen" />;
  if (!app.settings.input && page !== 'setup') return <Welcome />;
  switch (page) {
    case 'setup': return <Setup />;
    case 'tuner': return <Tuner key={arg ?? ''} id={arg} />;
    case 'calibrate': return <Calibrate start={arg} />;
    case 'doctor': return <Doctor chord={arg ?? 'Em'} />;
    case 'path': return <Path id={arg ?? 'foundations'} />;
    case 'pop': return <Pop />;
    case 'recording': return <RecordingScreen key={arg ?? ''} id={arg ?? ''} />;
    case 'lesson': return <Lesson id={arg ?? 'tuning'} />;
    case 'play': return <Play id={arg ?? ''} trainer={false} />;
    case 'train': return <Play id={arg ?? ''} trainer />;
    case 'add': return <AddSong path={(PATHS.find((p) => p.id === arg) ?? PATHS[0]).id} />;
    case 'guitars': return <Suspense fallback={<main className="screen" />}><Guitars song={arg} /></Suspense>;
    case 'echo': return <Echo />;
    case 'tone': return <Tone />;
    case 'lab': return <TestLab />;
    case 'debug': return <Debug />;
    default: return <Home />;
  }
}

export function App(): ReactNode {
  useEffect(() => void actions.load(), []);
  useAutoStart();
  return <Shell><Screen /></Shell>;
}
