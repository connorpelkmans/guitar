import { useEffect, type ReactNode } from 'react';
import { actions, useApp } from '../app/state';
import { PATHS } from '../coach/lessons';
import { Button } from './bits';
import { go, useRoute } from './route';
import { Calibrate } from './screens/Calibrate';
import { Debug } from './screens/Debug';
import { Doctor } from './screens/Doctor';
import { Echo } from './screens/Echo';
import { Home } from './screens/Home';
import { Import } from './screens/Import';
import { Lesson } from './screens/Lesson';
import { Path } from './screens/Path';
import { Play } from './screens/Play';
import { Setup } from './screens/Setup';
import { TestLab } from './screens/TestLab';
import { Tuner } from './screens/Tuner';
import { Shell, useAutoStart } from './Shell';

function Welcome(): ReactNode {
  return (
    <main className="screen" style={{ justifyContent: 'center' }}>
      <h1 style={{ fontSize: '4.6rem' }}>Play. I’ll listen.</h1>
      <p className="big soft">FretCoach hears your electric guitar through your audio interface, tells you which string isn’t ringing, and helps you fix it. Nothing leaves this computer.</p>
      <div className="row">
        <Button kind="main" onClick={() => go('/setup')}>Connect my guitar</Button>
        <Button onClick={() => void actions.updateSettings({ input: { kind: 'sim', deviceId: 'sim', label: 'Simulated guitar', channel: 0 } }).then(actions.startInput).then(() => go('/'))}>Look around with a simulated guitar</Button>
      </div>
      <p className="soft small">Works in Chrome on a desktop or laptop.</p>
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
    case 'tuner': return <Tuner />;
    case 'calibrate': return <Calibrate start={arg} />;
    case 'doctor': return <Doctor chord={arg ?? 'Em'} />;
    case 'path': return <Path id={arg ?? 'foundations'} />;
    case 'lesson': return <Lesson id={arg ?? 'tuning'} />;
    case 'play': return <Play id={arg ?? ''} trainer={false} />;
    case 'train': return <Play id={arg ?? ''} trainer />;
    case 'import': return <Import path={(PATHS.find((p) => p.id === arg) ?? PATHS[0]).id} />;
    case 'echo': return <Echo />;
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
