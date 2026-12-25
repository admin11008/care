import React, { useMemo, useState } from 'react';
import { useCare } from '../context/CareContext';
import { createMember, deleteMember, updateMember } from '../services/careService';
import type { Member } from '../types/care';
import { getMemberPathLabel } from '../utils/scope';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { ViewModeBar, type ViewMode } from './ViewModeBar';
import {
  ArrowUpDown,
  Edit3,
  Phone,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
  Check,
  ShieldAlert,
} from 'lucide-react';

interface MembersViewProps {
  scope: ScopeSelection;
}

export const MembersView: React.FC<MembersViewProps> = ({ scope }) => {
  const { careUser, scopedHierarchy, fullHierarchy } = useCare();
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [showAdd, setShowAdd] = useState(false);

  // Add form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [saving, setSaving] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');

  const canAdd = Boolean(careUser && (careUser.role === 'admin' || careUser.canAddMembers));
  const isAdmin = careUser?.role === 'admin';

  const availableUnits = useMemo(() => {
    return scopedHierarchy.units.filter((u) => {
      if (scope.projectId !== 'all' && u.projectId !== scope.projectId) return false;
      if (scope.areaId !== 'all' && u.areaId !== scope.areaId) return false;
      if (scope.ageId !== 'all' && u.ageId !== scope.ageId) return false;
      if (scope.groupId !== 'all' && u.groupId !== scope.groupId) return false;
      if (scope.unitId !== 'all' && u.id !== scope.unitId) return false;
      return true;
    });
  }, [scopedHierarchy.units, scope]);

  const members = useMemo(() => {
    let list = filterMembersByScope(scopedHierarchy.members, scope);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          (m.phone || '').toLowerCase().includes(q) ||
          getMemberPathLabel(m, fullHierarchy).toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) =>
      sortOrder === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
    );
  }, [scopedHierarchy.members, scope, search, sortOrder, fullHierarchy]);

  const unitCounts = useMemo(() => {
    return availableUnits.map((u) => ({
      unit: u,
      count: members.filter((m) => m.unitId === u.id).length,
      path: [
        fullHierarchy.areas.find((a) => a.id === u.areaId)?.name,
        fullHierarchy.groups.find((g) => g.id === u.groupId)?.name,
        u.name,
      ]
        .filter(Boolean)
        .join(' › '),
    }));
  }, [availableUnits, members, fullHierarchy]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careUser || !name.trim()) return;
    const unitId = selectedUnitId || availableUnits[0]?.id;
    const unit = scopedHierarchy.units.find((u) => u.id === unitId);
    if (!unit) return;

    setSaving(true);
    try {
      await createMember(
        {
          name: name.trim(),
          phone: phone.trim(),
          notes: notes.trim(),
          projectId: unit.projectId,
          areaId: unit.areaId,
          ageId: unit.ageId,
          groupId: unit.groupId,
          unitId: unit.id,
        },
        careUser.uid
      );
      setName('');
      setPhone('');
      setNotes('');
      setShowAdd(false);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (m: Member) => {
    setEditingId(m.id);
    setEditName(m.name);
    setEditPhone(m.phone || '');
  };

  const saveEdit = async (id: string) => {
    if (!editName.trim()) return;
    await updateMember(id, { name: editName.trim(), phone: editPhone.trim() });
    setEditingId(null);
  };

  const handleDelete = async (m: Member) => {
    if (!window.confirm(`Remove member "${m.name}"?`)) return;
    await deleteMember(m.id);
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="care-card rounded-3xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-pink-500 to-violet-500 text-white flex items-center justify-center shadow-md shadow-pink-200">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-800">Members Directory</h2>
            <p className="text-xs text-slate-500 font-medium">
              <span className="font-bold text-pink-600">{members.length}</span> members in current
              scope
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search name, phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full sm:w-48 pl-9 pr-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-medium outline-none focus:border-pink-400"
            />
          </div>
          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === 'asc' ? 'desc' : 'asc'))}
            className="px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold text-slate-600 hover:border-pink-200 flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-violet-500" />
            {sortOrder === 'asc' ? 'A → Z' : 'Z → A'}
          </button>
          <ViewModeBar value={viewMode} onChange={setViewMode} />
          {canAdd ? (
            <button
              type="button"
              onClick={() => {
                setSelectedUnitId(availableUnits[0]?.id || '');
                setShowAdd((v) => !v);
              }}
              className="care-btn-primary px-4 py-2 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              Add Member
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-700">
              <ShieldAlert className="w-3.5 h-3.5" />
              Add Member: Admin permission needed
            </span>
          )}
        </div>
      </div>

      {/* Add Member Form */}
      {showAdd && canAdd && (
        <form
          onSubmit={handleCreate}
          className="care-card rounded-3xl p-5 border-2 border-pink-200 animate-pop space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-pink-600 flex items-center gap-1.5">
              <Plus className="w-4 h-4" />
              Add New Member
            </h3>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="p-1 rounded-lg hover:bg-pink-50 text-slate-400 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {availableUnits.length === 0 ? (
            <p className="text-xs text-rose-600 font-semibold">
              No Units exist in this scope yet. Ask Admin to create a Project → Area → Age → Group →
              Unit first.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase">Unit *</label>
                <select
                  value={selectedUnitId || availableUnits[0]?.id || ''}
                  onChange={(e) => setSelectedUnitId(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-pink-400"
                >
                  {availableUnits.map((u) => {
                    const grp = fullHierarchy.groups.find((g) => g.id === u.groupId)?.name;
                    const area = fullHierarchy.areas.find((a) => a.id === u.areaId)?.name;
                    return (
                      <option key={u.id} value={u.id}>
                        {[area, grp, u.name].filter(Boolean).join(' › ')}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase">
                  Member Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-pink-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase">Phone</label>
                <input
                  type="tel"
                  placeholder="Optional phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 w-full px-3 py-2.5 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-pink-400"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full care-btn-primary py-2.5 px-4 rounded-xl text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Member'}
                </button>
              </div>
            </div>
          )}
        </form>
      )}

      {/* Views */}
      {members.length === 0 ? (
        <div className="care-card rounded-3xl p-10 text-center">
          <p className="text-sm font-bold text-slate-500">No members found in this scope.</p>
          <p className="text-xs text-slate-400 mt-1">
            {canAdd
              ? 'Click "Add Member" above to add members.'
              : 'Select another tab or ask Admin to add members.'}
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {members.map((m, idx) => {
            const avatarColors = [
              'from-pink-500 to-rose-400',
              'from-violet-500 to-purple-400',
              'from-sky-500 to-blue-400',
              'from-emerald-500 to-teal-400',
              'from-amber-500 to-orange-400',
            ];
            const color = avatarColors[idx % avatarColors.length];
            const isEditing = editingId === m.id;

            return (
              <div
                key={m.id}
                className="care-card rounded-2xl p-4 flex items-start justify-between gap-3 hover:border-pink-200 transition-all"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div
                    className={`w-10 h-10 rounded-2xl bg-gradient-to-br ${color} text-white font-extrabold text-sm flex items-center justify-center shrink-0 shadow-sm`}
                  >
                    {m.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="space-y-1.5">
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full px-2.5 py-1 rounded-lg border border-pink-300 text-xs font-bold outline-none"
                        />
                        <input
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="Phone"
                          className="w-full px-2.5 py-1 rounded-lg border border-purple-200 text-xs outline-none"
                        />
                      </div>
                    ) : (
                      <>
                        <p className="text-sm font-extrabold text-slate-800 truncate">{m.name}</p>
                        <p className="text-[11px] font-semibold text-violet-500 truncate mt-0.5">
                          {getMemberPathLabel(m, fullHierarchy)}
                        </p>
                        {m.phone && (
                          <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-1">
                            <Phone className="w-3 h-3 text-emerald-500" />
                            {m.phone}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {(canAdd || isAdmin) && (
                  <div className="flex items-center gap-1 shrink-0">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          onClick={() => saveEdit(m.id)}
                          className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 hover:bg-emerald-200 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="p-1.5 rounded-lg bg-slate-100 text-slate-500 hover:bg-slate-200 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => startEdit(m)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-violet-600 hover:bg-violet-50 cursor-pointer"
                          title="Edit"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleDelete(m)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : viewMode === 'list' ? (
        <div className="care-card rounded-3xl divide-y divide-purple-50 overflow-hidden">
          {members.map((m) => (
            <div
              key={m.id}
              className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-pink-50/40"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold text-slate-800 truncate">{m.name}</p>
                <p className="text-[11px] font-semibold text-violet-500 truncate">
                  {getMemberPathLabel(m, fullHierarchy)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {m.phone && (
                  <a
                    href={`tel:${m.phone}`}
                    className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold flex items-center gap-1"
                  >
                    <Phone className="w-3 h-3" />
                    {m.phone}
                  </a>
                )}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleDelete(m)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : viewMode === 'table' ? (
        <div className="rounded-3xl bg-white border border-purple-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto care-scroll">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-gradient-to-r from-pink-500 to-violet-500 text-white">
                  <th className="sticky left-0 z-20 bg-pink-500 px-4 py-3 text-left font-extrabold sticky-col-shadow">
                    Member
                  </th>
                  <th className="px-3 py-3 text-left font-extrabold">Unit / Path</th>
                  <th className="px-3 py-3 text-left font-extrabold">Phone</th>
                  {isAdmin && <th className="px-3 py-3 text-center font-extrabold">Action</th>}
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id} className="border-b border-purple-50 hover:bg-pink-50/40">
                    <td className="sticky left-0 z-10 bg-white px-4 py-2.5 font-extrabold text-slate-800 whitespace-nowrap sticky-col-shadow">
                      {m.name}
                    </td>
                    <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">
                      {getMemberPathLabel(m, fullHierarchy)}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                      {m.phone || '—'}
                    </td>
                    {isAdmin && (
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleDelete(m)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {unitCounts.map(({ unit, count, path }) => (
            <div key={unit.id} className="care-card rounded-2xl p-4 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-slate-800 truncate">{unit.name}</p>
                <p className="text-[11px] font-semibold text-slate-400 truncate">{path}</p>
              </div>
              <span className="px-3 py-1 rounded-xl bg-pink-50 text-pink-600 text-sm font-extrabold">
                {count}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
