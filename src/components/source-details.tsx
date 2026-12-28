import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { updateSource, type SourceSummary } from "@/lib/km-data";

const CLASSIFICATIONS = ["Public", "Internal", "Restricted", "Highly Restricted"];

export function SourceDetails({ source }: { source: SourceSummary }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(source.document_date ?? "");
  const [family, setFamily] = useState(source.source_family ?? "");
  const [code, setCode] = useState(source.reference_code ?? "");
  const [scope, setScope] = useState(source.scope ?? "");
  const [classification, setClassification] = useState(source.classification ?? "none");
  const [owner, setOwner] = useState(source.owner ?? "");
  const [reference, setReference] = useState(source.is_reference);
  const options = CLASSIFICATIONS.includes(classification) || classification === "none"
    ? CLASSIFICATIONS
    : [...CLASSIFICATIONS, classification];

  const save = useMutation({
    mutationFn: () =>
      updateSource(source, {
        document_date: date || null,
        source_family: family.trim() || null,
        reference_code: code.trim() || null,
        scope: scope.trim() || null,
        classification: classification === "none" ? null : classification,
        owner: owner.trim() || null,
        is_reference: reference,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["sources"] }),
        queryClient.invalidateQueries({ queryKey: ["events"] }),
      ]);
      setOpen(false);
      toast.success("Source details saved");
    },
    onError: () => toast.error("The details could not be saved."),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={`Edit details of ${source.title}`}>
          Details
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Source details</DialogTitle>
          <DialogDescription className="truncate">{source.title}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="sd-date">Document date</Label>
              <Input id="sd-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sd-class">Classification</Label>
              <Select value={classification} onValueChange={setClassification}>
                <SelectTrigger id="sd-class">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not set</SelectItem>
                  {options.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sd-family">Source family</Label>
              <Input id="sd-family" value={family} onChange={(e) => setFamily(e.target.value)} maxLength={80} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sd-scope">Scope</Label>
              <Input id="sd-scope" value={scope} onChange={(e) => setScope(e.target.value)} maxLength={80} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sd-code">Reference code</Label>
              <Input id="sd-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={40} placeholder="SRC-010" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sd-owner">Owner</Label>
              <Input id="sd-owner" value={owner} onChange={(e) => setOwner(e.target.value)} maxLength={120} />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Sources in the same family share an origin and are counted as one voice. Items in other
            documents that name this source by its reference code are counted with it. Restricted
            sources are left out of answers unless you ask for them.
          </p>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={reference} onCheckedChange={(v) => setReference(v === true)} />
            Reference material only (not evidence)
          </label>
          <DialogFooter>
            <Link to="/knowledge" search={{ source: source.id }} className={buttonVariants({ variant: "ghost" })}>
              See knowledge from this source
            </Link>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save details"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
