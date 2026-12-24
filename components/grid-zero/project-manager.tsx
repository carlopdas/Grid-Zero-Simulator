"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Project, getAllProjects, saveProject, deleteProject, createNewProject } from "@/lib/project-storage"
import { clearBrowserData } from "@/lib/browser-data"
import { PRIVACY_TEXT, clearDescription } from "@/lib/privacy-text"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { readCustomBatteries, mergeCustomBatteries } from "@/lib/battery-catalog"
import { 
  ConsumptionProfile, 
  GenerationData, 
  BatteryConfig, 
  GeneratorConfig, 
  TariffConfig, 
  AnalysisMode,
  InvestmentConfig,
} from "@/lib/grid-zero-types"
import { Save, FolderOpen, Trash2, ChevronDown, Plus, FileText, Download, Upload } from "lucide-react"
import { toast } from "sonner"
import { useRef } from "react"

interface ProjectManagerProps {
  projectName: string
  projectId: string | null
  onProjectNameChange: (name: string) => void
  onProjectLoad: (project: Project) => void
  onNewProject: () => void
  consumption: ConsumptionProfile
  generation: GenerationData
  battery: BatteryConfig
  generator: GeneratorConfig
  tariff: TariffConfig
  analysisMode: AnalysisMode
  windowClipping: number
  investment: InvestmentConfig
}

export function ProjectManager({
  projectName,
  projectId,
  onProjectNameChange,
  onProjectLoad,
  onNewProject,
  consumption,
  generation,
  battery,
  generator,
  tariff,
  analysisMode,
  windowClipping,
  investment,
}: ProjectManagerProps) {
  const [projects, setProjects] = useState<Project[]>([])
  const [saveDialogOpen, setSaveDialogOpen] = useState(false)
  const [loadDialogOpen, setLoadDialogOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setProjects(getAllProjects())
  }, [])

  const handleSave = () => {
    if (!projectName.trim()) {
      toast.error("Digite um nome para o projeto")
      return
    }

    const project = createNewProject(
      projectName,
      consumption,
      generation,
      battery,
      generator,
      tariff,
      analysisMode,
      windowClipping,
      investment
    )
    project.customBatteries = readCustomBatteries()
    
    if (projectId) {
      project.id = projectId
    }

    saveProject(project)
    setProjects(getAllProjects())
    setSaveDialogOpen(false)
    toast.success("Projeto salvo com sucesso!")
  }

  // Abrir um projeto junta as baterias dele às da biblioteca, sem apagar nenhuma (item 8).
  const announceBatteries = (added: number) => {
    if (added > 0) toast.info(`${added} bateria${added > 1 ? 's personalizadas do projeto entraram' : ' personalizada do projeto entrou'} na biblioteca.`)
  }
  const handleLoad = (project: Project) => {
    const added = mergeCustomBatteries(project.customBatteries ?? [])
    onProjectLoad(project)
    setLoadDialogOpen(false)
    toast.success(`Projeto "${project.name}" carregado`)
    announceBatteries(added)
    if (!project.investment) toast.info('Este projeto foi salvo sem a Análise de Investimento: os campos voltaram aos valores padrão.')
  }

  const handleDelete = (id: string, name: string) => {
    deleteProject(id)
    setProjects(getAllProjects())
    toast.success(`Projeto "${name}" excluído`)
  }

  // Apaga deste navegador os projetos, a biblioteca de baterias e as escolhas das telas (item 13d, achado B3).
  const [clearOpen, setClearOpen] = useState(false)
  // O aviso conta os projetos guardados agora: outra aba pode ter salvo depois que esta abriu.
  const openClearDialog = () => {
    setProjects(getAllProjects())
    setClearOpen(true)
  }
  const handleClearBrowserData = () => {
    try {
      clearBrowserData()
      toast.success(PRIVACY_TEXT.cleared)
    } catch {
      toast.error(PRIVACY_TEXT.clearFailed)
    }
    setProjects(getAllProjects())
    setClearOpen(false)
  }
  // Ao fechar o aviso, o foco volta ao botão Abrir (o aviso abre pelo menu, sem botão próprio).
  const openButtonRef = useRef<HTMLButtonElement>(null)

  // lib/project-file (com o zod) só é carregado ao exportar ou importar, para não pesar na página.
  const loadProjectFile = async () => {
    try {
      return await import("@/lib/project-file")
    } catch {
      toast.error('Não foi possível carregar esta parte do simulador. Recarregue a página e tente de novo.')
      return null
    }
  }
  // Export project to .gridzero file
  const handleExport = async () => {
    const fileModule = await loadProjectFile()
    if (!fileModule) return
    const { buildProjectFile } = fileModule
    const projectData = buildProjectFile({ name: projectName, consumption, generation, battery, generator, tariff, analysisMode, windowClipping, investment, customBatteries: readCustomBatteries() })

    const blob = new Blob([JSON.stringify(projectData, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${projectName || 'projeto'}.gridzero`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    // Libera o endereço depois que o download começou (item 13f, como na planilha do Excel).
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    toast.success("Projeto exportado com sucesso!")
  }

  // Import project from .gridzero file
  const handleImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = async (e) => {
      // A importação confere o arquivo e o simula uma vez antes de trocar a tela (item 8, achado M7).
      const fileModule = await loadProjectFile()
      if (!fileModule) return
      const { parseProjectFile } = fileModule
      try {
        const parsed = parseProjectFile(String(e.target?.result ?? ''), file.name)
        if (!parsed.ok) {
          toast.error(parsed.error)
          return
        }
        const added = mergeCustomBatteries(parsed.project.customBatteries ?? [])
        onProjectLoad(parsed.project)
        onProjectNameChange(parsed.project.name)
        toast.success(`Projeto "${parsed.project.name}" importado com sucesso!`)
        announceBatteries(added)
        parsed.notes.forEach((note) => toast.info(note))
      } catch (error) {
        console.error('Erro ao importar o projeto:', error)
        toast.error('Não foi possível importar este arquivo.')
      }
    }
    reader.onerror = () => toast.error('Não foi possível ler o arquivo.')
    reader.readAsText(file)
    
    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
      {/* Project Name Input: no celular ocupa o espaço que sobra da linha (item 13f). */}
      <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
        <FileText className="hidden h-4 w-4 shrink-0 text-muted-foreground sm:block" />
        <Input
          value={projectName}
          onChange={(e) => onProjectNameChange(e.target.value)}
          placeholder="Nome do Projeto"
          aria-label="Nome do projeto"
          className="h-8 w-full min-w-0 text-sm sm:w-40"
        />
      </div>

      {/* Save Button */}
      <Dialog open={saveDialogOpen} onOpenChange={setSaveDialogOpen}>
        <DialogTrigger asChild>
          <Button variant="outline" size="sm" className="h-8 gap-1" aria-label="Salvar projeto">
            <Save className="h-3 w-3" />
            <span className="hidden sm:inline">Salvar</span>
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Salvar Projeto</DialogTitle>
            <DialogDescription>
              Salve sua configuração para editar depois. {PRIVACY_TEXT.storage}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="projectName">Nome do Projeto / Cliente</Label>
              <Input
                id="projectName"
                value={projectName}
                onChange={(e) => onProjectNameChange(e.target.value)}
                placeholder="Ex: Fazenda Solar Norte"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSave} className="btn-gradient">
              <Save className="mr-2 h-4 w-4" />
              Salvar Projeto
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Load Projects Dropdown */}
      <DropdownMenu open={loadDialogOpen} onOpenChange={setLoadDialogOpen}>
        <DropdownMenuTrigger asChild>
          <Button ref={openButtonRef} variant="outline" size="sm" className="h-8 gap-1" aria-label="Abrir projeto salvo">
            <FolderOpen className="h-3 w-3" />
            <span className="hidden sm:inline">Abrir</span>
            <ChevronDown className="h-3 w-3" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>Projetos Salvos</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {projects.length === 0 ? (
            <DropdownMenuItem disabled>
              Nenhum projeto salvo
            </DropdownMenuItem>
          ) : (
            projects.map((project) => (
              <DropdownMenuItem
                key={project.id}
                className="flex items-center justify-between"
              >
                <button
                  onClick={() => handleLoad(project)}
                  className="flex-1 text-left"
                >
                  <div className="font-medium">{project.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {new Date(project.updatedAt).toLocaleDateString('pt-BR')}
                  </div>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-destructive hover:text-destructive"
                  aria-label={`Excluir o projeto ${project.name}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    handleDelete(project.id, project.name)
                  }}
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </DropdownMenuItem>
            ))
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onNewProject}>
            <Plus className="mr-2 h-4 w-4" />
            Novo Projeto
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={openClearDialog}>
            <Trash2 className="mr-2 h-4 w-4" />
            {PRIVACY_TEXT.clearButton}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={clearOpen} onOpenChange={setClearOpen}>
        <AlertDialogContent onCloseAutoFocus={(event) => { event.preventDefault(); openButtonRef.current?.focus() }}>
          <AlertDialogHeader>
            <AlertDialogTitle>{PRIVACY_TEXT.clearTitle}</AlertDialogTitle>
            <AlertDialogDescription>{clearDescription(projects.length)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={handleClearBrowserData}>{PRIVACY_TEXT.clearConfirm}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Export Button */}
      <Button variant="outline" size="sm" className="h-8 gap-1" onClick={handleExport} aria-label="Exportar projeto">
        <Download className="h-3 w-3" />
        <span className="hidden sm:inline">Exportar</span>
      </Button>

      {/* Import Button */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".gridzero,.json"
        onChange={handleImport}
        className="hidden"
      />
      <Button 
        variant="outline" 
        size="sm" 
        className="h-8 gap-1" 
        onClick={() => fileInputRef.current?.click()}
        aria-label="Importar projeto"
      >
        <Upload className="h-3 w-3" />
        <span className="hidden sm:inline">Importar</span>
      </Button>
    </div>
  )
}
