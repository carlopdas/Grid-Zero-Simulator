"use client"

import { Button } from "@/components/ui/button"
import { 
  Battery, 
  Zap, 
  TrendingUp, 
  BarChart3, 
  ArrowRight,
  CheckCircle2,
  Shield,
  ChevronRight
} from "lucide-react"
import Link from "next/link"
import { PRIVACY_TEXT } from "@/lib/privacy-text"

// Hero Section
function HeroSection() {
  return (
    <section className="relative overflow-hidden bg-white px-6 py-24 lg:px-8 lg:py-32">
      {/* Background decoration */}
      <div className="absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 h-[600px] w-[600px] rounded-full bg-[#2563EB]/5 blur-3xl" />
        <div className="absolute right-0 bottom-0 translate-x-1/2 translate-y-1/2 h-[400px] w-[400px] rounded-full bg-[#2563EB]/5 blur-3xl" />
      </div>
      
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-8 items-center">
          {/* Left content */}
          <div className="text-center lg:text-left">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#2563EB]/10 px-4 py-2 text-sm font-medium text-[#2563EB] mb-6">
              <Zap className="h-4 w-4" />
              Simulador de bateria, fotovoltaico e gerador
            </div>
            
            <h1 className="text-4xl font-bold tracking-tight text-[#0F172A] sm:text-5xl lg:text-6xl xl:text-7xl">
              Simule sistemas de{" "}
              <span className="text-[#2563EB]">armazenamento de energia</span>{" "}
              hora a hora
            </h1>
            
            <p className="mt-6 text-lg leading-8 text-[#64748B] max-w-xl mx-auto lg:mx-0">
              Simule um ano inteiro de operação, hora a hora, com bateria, sistema fotovoltaico e gerador a diesel,
              e compare a fatura e o retorno do investimento com e sem o sistema.
            </p>
            
            <div className="mt-10 flex flex-col sm:flex-row gap-4 justify-center lg:justify-start">
              <Button 
                asChild
                size="lg" 
                className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white px-8 py-6 text-base rounded-xl transition-all hover:scale-105 hover:shadow-lg hover:shadow-[#2563EB]/25"
              >
                <Link href="/simulator">
                  Abrir o simulador
                  <ArrowRight className="ml-2 h-5 w-5" />
                </Link>
              </Button>
              <Button 
                asChild
                variant="outline" 
                size="lg" 
                className="border-[#E2E8F0] text-[#0F172A] hover:bg-[#F8FAFC] px-8 py-6 text-base rounded-xl"
              >
                <a href="#como-funciona">Como funciona</a>
              </Button>
            </div>
          </div>
          
          {/* Right content - Platform mockup */}
          <div className="relative">
            <div className="relative rounded-2xl bg-gradient-to-br from-[#F8FAFC] to-white border border-[#E2E8F0] p-4 shadow-2xl shadow-[#0F172A]/5">
              {/* Browser chrome */}
              <div className="flex items-center gap-2 pb-4 border-b border-[#E2E8F0]">
                <div className="flex gap-1.5">
                  <div className="h-3 w-3 rounded-full bg-[#EF4444]" />
                  <div className="h-3 w-3 rounded-full bg-[#F59E0B]" />
                  <div className="h-3 w-3 rounded-full bg-[#22C55E]" />
                </div>
                <div className="flex-1 flex justify-center">
                  <div className="bg-[#F1F5F9] rounded-lg px-4 py-1.5 text-xs text-[#64748B]">
                    Ilustração da tela de resultados
                  </div>
                </div>
              </div>
              
              {/* Dashboard preview */}
              <div className="mt-4 space-y-4">
                {/* KPI row */}
                <div className="grid grid-cols-3 gap-3">
                  {/* Só rótulos e unidades: a ilustração não mostra resultado de projeto nenhum (item 9 do plano). */}
                  {[
                    { label: "Geração", value: "kWh/ano", color: "#22C55E" },
                    { label: "Autoconsumo", value: "%", color: "#2563EB" },
                    { label: "Economia", value: "R$/ano", color: "#8B5CF6" },
                  ].map((kpi, i) => (
                    <div key={i} className="rounded-xl bg-white border border-[#E2E8F0] p-3">
                      <p className="text-[10px] text-[#64748B] uppercase tracking-wider">{kpi.label}</p>
                      <p className="text-lg font-bold mt-1" style={{ color: kpi.color }}>{kpi.value}</p>
                    </div>
                  ))}
                </div>
                
                {/* Chart placeholder */}
                <div className="rounded-xl bg-gradient-to-br from-[#F8FAFC] to-white border border-[#E2E8F0] p-4 h-40">
                  <div className="flex items-end justify-between h-full gap-2">
                    {[40, 65, 45, 80, 55, 70, 90, 60, 75, 85, 50, 95].map((h, i) => (
                      <div key={i} className="flex-1 flex flex-col justify-end gap-1">
                        <div 
                          className="rounded-sm bg-gradient-to-t from-[#2563EB] to-[#60A5FA]" 
                          style={{ height: `${h}%` }}
                        />
                        <div 
                          className="rounded-sm bg-[#F59E0B]/30" 
                          style={{ height: `${h * 0.3}%` }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            
            {/* Floating badge */}
            <div className="absolute -bottom-4 -left-4 bg-white rounded-xl border border-[#E2E8F0] shadow-lg p-4 flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-[#22C55E]/10 flex items-center justify-center">
                <CheckCircle2 className="h-5 w-5 text-[#22C55E]" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">Todas as horas</p>
                <p className="text-xs text-[#64748B]">do ano de referência</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

// Key Metrics Section
function MetricsSection() {
  // O que o simulador faz, sem números de desempenho ou de clientes que não dá para conferir (item 9).
  const metrics = [
    {
      value: "Hora a hora",
      label: "Um ano inteiro",
      description: "Cada simulação percorre todas as horas do ano de referência (8.760, ou 8.784 em ano bissexto), com dias úteis, feriados e horário de ponta"
    },
    {
      value: "3 cenários",
      label: "Sem sistema, só FV e FV com bateria",
      description: "A economia e o investimento de cada cenário aparecem lado a lado"
    },
    {
      value: "Lei 14.300",
      label: "Grid Zero ou injeção na rede",
      description: "Sem exportar, a sobra é cortada; com injeção, ela vira crédito que abate o consumo, com o Fio B que a lei prevê para o tipo de GD"
    }
  ]
  
  return (
    <section className="bg-[#F8FAFC] px-6 py-20 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-8 md:grid-cols-3">
          {metrics.map((metric, i) => (
            <div 
              key={i} 
              className="relative bg-white rounded-2xl border border-[#E2E8F0] p-8 shadow-sm transition-all hover:shadow-md hover:-translate-y-1"
            >
              <p className="text-4xl font-bold text-[#2563EB] lg:text-5xl">{metric.value}</p>
              <p className="mt-2 text-lg font-semibold text-[#0F172A]">{metric.label}</p>
              <p className="mt-2 text-sm text-[#64748B]">{metric.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// Features Section
function FeaturesSection() {
  const features = [
    {
      icon: Battery,
      title: "Bateria",
      description: "Simule o banco de baterias com o perfil de carga, as tarifas, a janela de carga, a descarga no horário de ponta e a arbitragem."
    },
    {
      icon: BarChart3,
      title: "Análise econômica",
      description: "Veja a fatura do Grupo A antes e depois, a economia, o payback, a TIR e o VPL de cada cenário."
    },
    {
      icon: TrendingUp,
      title: "Grid Zero ou injeção",
      description: "Simule a operação ligada à rede sem exportar energia, ou com injeção e créditos pela Lei 14.300/2022."
    },
    {
      icon: Shield,
      title: "Relatório",
      description: "Imprima o resumo da simulação em PDF, exporte os resultados em JSON e um dia hora a hora com o resumo dos meses em Excel."
    }
  ]
  
  return (
    <section id="recursos" className="bg-white px-6 py-20 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <h2 className="text-3xl font-bold text-[#0F172A] sm:text-4xl">
            O que o simulador calcula
          </h2>
          <p className="mt-4 text-lg text-[#64748B]">
            Bateria, fotovoltaico, gerador, tarifa e investimento na mesma tela
          </p>
        </div>
        
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
          {features.map((feature, i) => (
            <div 
              key={i}
              className="group relative bg-[#F8FAFC] rounded-2xl p-6 transition-all hover:bg-white hover:shadow-lg hover:shadow-[#0F172A]/5 hover:-translate-y-1"
            >
              <div className="h-12 w-12 rounded-xl bg-[#2563EB]/10 flex items-center justify-center mb-4 group-hover:bg-[#2563EB] transition-colors">
                <feature.icon className="h-6 w-6 text-[#2563EB] group-hover:text-white transition-colors" />
              </div>
              <h3 className="text-lg font-semibold text-[#0F172A] mb-2">{feature.title}</h3>
              <p className="text-sm text-[#64748B] leading-relaxed">{feature.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// How It Works Section
function HowItWorksSection() {
  const steps = [
    {
      number: "01",
      title: "Informe os dados",
      description: "Perfil de consumo, geração fotovoltaica, bateria, gerador, tarifa e investimento"
    },
    {
      number: "02",
      title: "Simule o ano",
      description: "O simulador calcula o fluxo de energia de cada hora do ano e a fatura de cada mês"
    },
    {
      number: "03",
      title: "Analise os resultados",
      description: "Veja os indicadores e os gráficos, compare os cenários e imprima o relatório"
    }
  ]
  
  return (
    <section id="como-funciona" className="bg-[#F8FAFC] px-6 py-20 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="text-center max-w-2xl mx-auto mb-16">
          <h2 className="text-3xl font-bold text-[#0F172A] sm:text-4xl">
            Como funciona
          </h2>
          <p className="mt-4 text-lg text-[#64748B]">
            Três passos para simular o seu projeto
          </p>
        </div>
        
        <div className="grid gap-8 md:grid-cols-3">
          {steps.map((step, i) => (
            <div key={i} className="relative">
              {i < steps.length - 1 && (
                <div className="hidden md:block absolute top-12 left-1/2 w-full h-0.5 bg-gradient-to-r from-[#2563EB]/20 to-transparent" />
              )}
              <div className="relative bg-white rounded-2xl border border-[#E2E8F0] p-8 text-center">
                <div className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-[#2563EB] text-white text-xl font-bold mb-4">
                  {step.number}
                </div>
                <h3 className="text-xl font-semibold text-[#0F172A] mb-2">{step.title}</h3>
                <p className="text-sm text-[#64748B]">{step.description}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// CTA Section
function CTASection() {
  return (
    <section className="bg-[#0F172A] px-6 py-20 lg:px-8">
      <div className="mx-auto max-w-4xl text-center">
        <h2 className="text-3xl font-bold text-white sm:text-4xl lg:text-5xl">
          Pronto para simular o seu próximo projeto?
        </h2>
        <p className="mt-6 text-lg text-[#94A3B8]">
          Abra o simulador, informe os dados do projeto e compare os cenários.
        </p>
        <div className="mt-10 flex flex-col sm:flex-row gap-4 justify-center">
          <Button 
            asChild
            size="lg" 
            className="bg-[#2563EB] hover:bg-[#3B82F6] text-white px-8 py-6 text-base rounded-xl transition-all hover:scale-105"
          >
            <Link href="/simulator">
              Abrir o simulador
              <ChevronRight className="ml-2 h-5 w-5" />
            </Link>
          </Button>
        </div>
      </div>
    </section>
  )
}

// Footer
function Footer() {
  return (
    <footer className="bg-[#0F172A] border-t border-[#1E293B] px-6 py-12 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#2563EB] flex items-center justify-center">
              <Battery className="h-5 w-5 text-white" />
            </div>
            <span className="text-lg font-bold text-white">Grid-Zero Sizing Platform</span>
          </div>
          
          <nav className="flex gap-8">
            <a href="#recursos" className="text-sm text-[#94A3B8] hover:text-white transition-colors">Recursos</a>
            <a href="#como-funciona" className="text-sm text-[#94A3B8] hover:text-white transition-colors">Como funciona</a>
            <Link href="/simulator" className="text-sm text-[#94A3B8] hover:text-white transition-colors">Simulador</Link>
          </nav>
          
          <p className="text-sm text-[#64748B]">
            Simulador de armazenamento de energia
          </p>
        </div>
        <p className="mt-8 text-center text-xs text-[#94A3B8] md:text-left">{PRIVACY_TEXT.analytics}</p>
      </div>
    </footer>
  )
}

// Navbar
function Navbar() {
  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-lg border-b border-[#E2E8F0]">
      <div className="mx-auto max-w-7xl px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-[#2563EB] flex items-center justify-center">
              <Battery className="h-5 w-5 text-white" />
            </div>
            <span className="text-lg font-bold text-[#0F172A]">Grid-Zero</span>
          </div>
          
          <nav className="hidden md:flex items-center gap-8">
            <a href="#recursos" className="text-sm font-medium text-[#64748B] hover:text-[#0F172A] transition-colors">Recursos</a>
            <a href="#como-funciona" className="text-sm font-medium text-[#64748B] hover:text-[#0F172A] transition-colors">Como funciona</a>
          </nav>
          
          <div className="flex items-center gap-4">
            <Button asChild className="bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg">
              <Link href="/simulator">Abrir o simulador</Link>
            </Button>
          </div>
        </div>
      </div>
    </header>
  )
}

// Main Landing Page Component
export function LandingPage() {
  return (
    <div className="min-h-screen bg-white">
      <Navbar />
      <main className="pt-16">
        <HeroSection />
        <MetricsSection />
        <FeaturesSection />
        <HowItWorksSection />
        <CTASection />
      </main>
      <Footer />
    </div>
  )
}
