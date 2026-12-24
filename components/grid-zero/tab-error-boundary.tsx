"use client"

import { Component, type ReactNode } from "react"
import { AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"

// Item 8 do plano (achado M7): se uma aba não consegue mostrar os dados do projeto, só ela mostra o aviso, e
// o resto da página continua funcionando. Trocar de aba ou de projeto tenta de novo (pela chave do componente).
interface Props { children: ReactNode; tabName: string }
interface State { failed: boolean }

export class TabErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error(`Erro ao mostrar a aba ${this.props.tabName}:`, error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div role="alert" className="flex flex-col items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-200">
        <p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" />A aba {this.props.tabName} não conseguiu mostrar os dados deste projeto. Confira os valores das outras abas ou abra outro projeto.</p>
        <Button type="button" variant="outline" size="sm" onClick={() => this.setState({ failed: false })}>Tentar de novo</Button>
      </div>
    )
  }
}
