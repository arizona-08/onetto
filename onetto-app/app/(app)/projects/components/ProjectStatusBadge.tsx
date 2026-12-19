import type { ProjectStatus } from "@/lib/projects/projects";

const labels: Record<ProjectStatus, string> = {
  ACTIVE: "En cours",
  COMPLETED: "Terminé et réglé",
  CANCELLED: "Annulé",
};

export default function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${status === "COMPLETED" ? "bg-green-50 text-green-800" : status === "CANCELLED" ? "bg-red-50 text-red-700" : "bg-ui-primary-soft text-ui-primary"}`}>{labels[status]}</span>;
}
