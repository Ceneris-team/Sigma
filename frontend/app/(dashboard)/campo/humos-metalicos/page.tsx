'use client';

import { Suspense } from 'react';
import { AgentesQuimicosCampoForm } from '../components/AgentesQuimicosCampoForm';
import { CONFIG_HUMOS_METALICOS } from '../agentes-quimicos-campo.config';

export default function HumosMetalicosPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <AgentesQuimicosCampoForm config={CONFIG_HUMOS_METALICOS} />
    </Suspense>
  );
}
