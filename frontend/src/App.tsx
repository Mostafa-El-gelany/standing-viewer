import { useState } from 'react';
import {
  DEFAULT_RESOLVER_CONFIG,
  type ContestDataset,
  type ResolverConfig,
} from '@resolver/shared';
import { SetupView } from './components/SetupView';
import { ResolverView } from './components/ResolverView';

export default function App() {
  const [mode, setMode] = useState<'setup' | 'resolver'>('setup');
  const [dataset, setDataset] = useState<ContestDataset | null>(null);
  const [config, setConfig] = useState<ResolverConfig>(DEFAULT_RESOLVER_CONFIG);

  if (mode === 'resolver' && dataset) {
    return (
      <ResolverView
        dataset={dataset}
        config={config}
        onExit={() => setMode('setup')}
      />
    );
  }

  return (
    <SetupView
      dataset={dataset}
      config={config}
      onDatasetLoaded={setDataset}
      onConfigChange={setConfig}
      onStartResolver={() => {
        if (dataset) setMode('resolver');
      }}
    />
  );
}
