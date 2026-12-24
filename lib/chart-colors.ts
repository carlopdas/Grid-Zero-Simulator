export const ENERGY_SERIES = {
  load: { key: 'load', label: 'Carga do cliente', color: 'var(--chart-load)', style: 'solid' },
  solarUseful: { key: 'solarUseful', label: 'Solar útil', color: 'var(--chart-solar)', style: 'solid' },
  solarOriginal: { key: 'solarOriginal', label: 'Solar original', color: 'var(--chart-solar)', style: 'dashed' },
  curtailed: { key: 'curtailed', label: 'Sobra cortada', color: 'var(--chart-clipping)', style: 'solid' },
  chargeSolar: { key: 'chargeSolar', label: 'Carga bateria solar', color: 'var(--chart-storage)', style: 'solid' },
  chargeGrid: { key: 'chargeGrid', label: 'Carga bateria rede', color: 'var(--chart-grid-charge)', style: 'solid' },
  discharge: { key: 'discharge', label: 'Descarga bateria', color: 'var(--chart-discharge)', style: 'solid' },
  gridImport: { key: 'gridImport', label: 'Importação da rede', color: 'var(--chart-import)', style: 'solid' },
  gridExport: { key: 'gridExport', label: 'Injeção na rede', color: 'var(--chart-export)', style: 'solid' },
  generator: { key: 'generator', label: 'Gerador', color: 'var(--chart-generator)', style: 'solid' },
  soc: { key: 'soc', label: 'SOC', color: 'var(--chart-soc)', style: 'dashed' },
} as const
