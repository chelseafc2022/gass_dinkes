"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  ExternalLink,
  FileText,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { api } from "@/lib/api";
import { roleNames } from "@/components/gass/navigation";
import { useAuth } from "@/components/gass/providers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type ManualBook = {
  id: string;
  title: string;
  description: string | null;
  targetRole: string;
  fileName: string;
  fileSize: number;
  uploadedBy: string | null;
  createdAt: string;
  updatedAt: string;
};

const apiUrl = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api"
).replace(/\/$/, "");

const TARGET_ROLE_OPTIONS = [
  { value: "OPERATOR_PUSKESMAS", label: "Operator Puskesmas" },
  { value: "AKUN_BIDANG", label: "Admin Bidang" },
  { value: "AKUN_SEKSI", label: "Admin Seksi" },
  { value: "ADMIN_DINKES", label: "Admin Dinkes" },
  { value: "KEPALA_DINAS", label: "Kepala Dinas" },
  { value: "ALL", label: "Semua Peran" },
];

const formatSize = (bytes: number) => {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

const roleLabel = (role: string) =>
  role === "ALL" ? "Semua Peran" : roleNames[role] ?? role;

export default function ManualBookPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const isAdmin = user?.role === "ADMIN_DINKES";

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ManualBook | null>(null);
  const [deleting, setDeleting] = useState<ManualBook | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [targetRole, setTargetRole] = useState("OPERATOR_PUSKESMAS");
  const [file, setFile] = useState<File | null>(null);
  const [formError, setFormError] = useState("");

  const { data: items = [], isLoading } = useQuery<ManualBook[]>({
    queryKey: ["manual-books"],
    queryFn: () => api("/manual-books"),
  });

  const openCreate = () => {
    setEditing(null);
    setTitle("");
    setDescription("");
    setTargetRole("OPERATOR_PUSKESMAS");
    setFile(null);
    setFormError("");
    setDialogOpen(true);
  };

  const openEdit = (item: ManualBook) => {
    setEditing(item);
    setTitle(item.title);
    setDescription(item.description ?? "");
    setTargetRole(item.targetRole);
    setFile(null);
    setFormError("");
    setDialogOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error("Judul manual book wajib diisi.");
      if (!editing && !file) throw new Error("Pilih file PDF untuk diunggah.");

      const fd = new FormData();
      fd.append("title", title.trim());
      fd.append("description", description.trim());
      fd.append("targetRole", targetRole);
      if (file) fd.append("file", file);

      const url = editing
        ? `${apiUrl}/manual-books/${editing.id}`
        : `${apiUrl}/manual-books`;
      const res = await fetch(url, {
        method: editing ? "PUT" : "POST",
        credentials: "include",
        headers: { "X-Gass-Client": "web" },
        body: fd,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          Array.isArray(body.message)
            ? body.message.join(", ")
            : body.message || "Gagal menyimpan manual book.",
        );
      }
      return res.json();
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["manual-books"] });
      setDialogOpen(false);
    },
    onError: (e: Error) => setFormError(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/manual-books/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["manual-books"] });
      setDeleting(null);
    },
  });

  const previewPdf = async (item: ManualBook) => {
    const res = await api<{ ticket: string }>(`/manual-books/${item.id}/ticket`);
    window.open(
      `${apiUrl}/manual-books/${item.id}/file?ticket=${encodeURIComponent(res.ticket)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Manual Book
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Unggah dan kelola dokumen panduan PDF (termasuk Manual Book Operator
            Puskesmas) untuk web dan aplikasi mobile.
          </p>
        </div>
        {isAdmin && (
          <Button onClick={openCreate} className="gap-2 self-start sm:self-auto">
            <Plus className="h-4 w-4" />
            Unggah Manual Book
          </Button>
        )}
      </div>

      <Card className="border-border/60 shadow-sm">
        <CardHeader className="border-b border-border/50 p-4 sm:p-5">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-700" />
            Daftar Dokumen Panduan ({items.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="w-12 text-center text-xs">No</TableHead>
                  <TableHead className="text-xs">Judul & Deskripsi</TableHead>
                  <TableHead className="text-xs">Sasaran Peran</TableHead>
                  <TableHead className="text-xs">Berkas PDF</TableHead>
                  <TableHead className="text-xs">Diperbarui</TableHead>
                  <TableHead className="text-xs text-right pr-4">
                    Tindakan
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="h-28 text-center text-xs text-muted-foreground"
                    >
                      Memuat daftar manual book...
                    </TableCell>
                  </TableRow>
                ) : items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={6}
                      className="h-32 text-center text-xs text-muted-foreground"
                    >
                      Belum ada dokumen manual book yang diunggah.
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((item, idx) => (
                    <TableRow key={item.id}>
                      <TableCell className="text-center text-xs text-muted-foreground">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <div className="font-medium text-sm text-foreground">
                          {item.title}
                        </div>
                        {item.description && (
                          <div className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                            {item.description}
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">
                          {roleLabel(item.targetRole)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="flex items-center gap-1.5 font-medium text-foreground">
                          <FileText className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                          <span className="truncate max-w-[180px]">
                            {item.fileName}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">
                          {formatSize(item.fileSize)}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                        {new Date(item.updatedAt).toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                        })}
                        {item.uploadedBy && (
                          <div className="text-[11px] truncate max-w-[140px]">
                            {item.uploadedBy}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right pr-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void previewPdf(item)}
                            className="h-8 gap-1 text-xs"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Lihat
                          </Button>
                          {isAdmin && (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => openEdit(item)}
                                className="h-8 px-2.5"
                                title="Edit"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setDeleting(item)}
                                className="h-8 px-2.5 text-destructive hover:text-destructive"
                                title="Hapus"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Modal Tambah / Edit Manual Book */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit Manual Book" : "Unggah Manual Book"}
            </DialogTitle>
            <DialogDescription>
              Unggah dokumen panduan dalam format PDF (maksimal 20 MB).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="mb-title">Judul Dokumen *</Label>
              <Input
                id="mb-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Manual Book Operator Puskesmas"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mb-role">Sasaran Peran *</Label>
              <Select value={targetRole} onValueChange={setTargetRole}>
                <SelectTrigger id="mb-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TARGET_ROLE_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mb-desc">Deskripsi Singkat</Label>
              <Textarea
                id="mb-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Keterangan singkat isi panduan..."
                rows={3}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mb-file">
                File PDF {editing ? "(opsional jika tidak mengganti file)" : "*"}
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="mb-file"
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="cursor-pointer"
                />
              </div>
              {editing && !file && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Upload className="h-3 w-3" />
                  File saat ini: {editing.fileName} ({formatSize(editing.fileSize)})
                </p>
              )}
            </div>

            {formError && (
              <p className="text-xs text-destructive font-medium">{formError}</p>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={saveMutation.isPending}
            >
              Batal
            </Button>
            <Button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending ? "Menyimpan..." : "Simpan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Konfirmasi Hapus */}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Hapus Manual Book?</DialogTitle>
            <DialogDescription>
              Dokumen &ldquo;{deleting?.title}&rdquo; akan dihapus permanen dari
              server.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleting(null)}
              disabled={deleteMutation.isPending}
            >
              Batal
            </Button>
            <Button
              variant="destructive"
              onClick={() => deleting && deleteMutation.mutate(deleting.id)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? "Menghapus..." : "Hapus"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
