import { useCallback, useEffect, useState } from "react";
import Axios from "axios";
import { useSnackbar } from "notistack";
import {
  Box,
  Button,
  Card,
  Chip,
  Container,
  Grid,
  MenuItem,
  Rating,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import Page from "../components/Page";
import PageHeader from "../components/PageHeader";
import EntityTable from "../components/EntityTable";
import FormDialog from "../components/FormDialog";
import ConfirmDialog from "../components/ConfirmDialog";
import Label from "../components/Label";
import Iconify from "../components/Iconify";
import { StatCard } from "../sections/dashboard/DashboardWidgets";
import { fMoney } from "../sections/memberships/membershipUtils";
import { api, can, errorMessage } from "../utils/api";

const DEPARTMENTS = ["management", "sales", "front_desk", "training", "nutrition", "finance", "operations"];
const EMP_TYPES = ["full_time", "part_time", "contract", "freelance"];

const EMPTY_EMP = {
  fullName: "",
  email: "",
  phone: "",
  department: "operations",
  designation: "",
  employmentType: "full_time",
  status: "active",
  salary: { baseSalary: 0, allowance: 0, bankAccount: "", taxId: "" },
  branch: "",
};

export default function Hr() {
  const { enqueueSnackbar } = useSnackbar();
  const canManage = can("hr.manage");
  const [tab, setTab] = useState("employees");
  const [employees, setEmployees] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [report, setReport] = useState(null);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);

  const [empOpen, setEmpOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [empForm, setEmpForm] = useState(EMPTY_EMP);

  const [docOpen, setDocOpen] = useState(false);
  const [activeEmp, setActiveEmp] = useState(null);
  const [docForm, setDocForm] = useState({ name: "", category: "contract", notes: "" });

  const [holidayOpen, setHolidayOpen] = useState(false);
  const [holidayForm, setHolidayForm] = useState({ date: new Date().toISOString().slice(0, 10), name: "", description: "" });

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewForm, setReviewForm] = useState({ employee: "", period: new Date().toISOString().slice(0, 7), rating: 4, strengths: "", goals: "" });

  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [empRes, holRes, revRes, repRes] = await Promise.all([
        Axios.get(api("/api/hr/employees")),
        Axios.get(api("/api/hr/holidays")),
        Axios.get(api("/api/hr/reviews")),
        Axios.get(api("/api/hr/reports")),
      ]);
      setEmployees(empRes.data || []);
      setHolidays(holRes.data || []);
      setReviews(revRes.data || []);
      setReport(repRes.data || null);

      Axios.get(api("/api/branches"))
        .then((r) => setBranches(r.data || []))
        .catch(() => {});
    } catch (err) {
      enqueueSnackbar(errorMessage(err, "Could not load HR records"), { variant: "error" });
    } finally {
      setLoading(false);
    }
  }, [enqueueSnackbar]);

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setEditing(null);
    setEmpForm(EMPTY_EMP);
    setEmpOpen(true);
  };

  const openEdit = (e) => {
    setEditing(e);
    setEmpForm({
      fullName: e.fullName || "",
      email: e.email || "",
      phone: e.phone || "",
      department: e.department || "operations",
      designation: e.designation || "",
      employmentType: e.employmentType || "full_time",
      status: e.status || "active",
      salary: {
        baseSalary: e.salary?.baseSalary || 0,
        allowance: e.salary?.allowance || 0,
        bankAccount: e.salary?.bankAccount || "",
        taxId: e.salary?.taxId || "",
      },
      branch: e.branch?._id || "",
    });
    setEmpOpen(true);
  };

  const saveEmployee = async () => {
    const payload = {
      ...empForm,
      salary: {
        ...empForm.salary,
        baseSalary: Number(empForm.salary.baseSalary) || 0,
        allowance: Number(empForm.salary.allowance) || 0,
      },
    };
    if (editing) await Axios.patch(api(`/api/hr/employees/${editing._id}`), payload);
    else await Axios.post(api("/api/hr/employees"), payload);
    setEmpOpen(false);
    enqueueSnackbar(editing ? "Employee updated" : "Employee created", { variant: "success" });
    load();
  };

  const submitDoc = async () => {
    await Axios.post(api(`/api/hr/employees/${activeEmp._id}/documents`), docForm);
    setDocOpen(false);
    enqueueSnackbar("Document added", { variant: "success" });
    load();
  };

  const saveHoliday = async () => {
    await Axios.post(api("/api/hr/holidays"), holidayForm);
    setHolidayOpen(false);
    enqueueSnackbar("Holiday added", { variant: "success" });
    load();
  };

  const saveReview = async () => {
    await Axios.post(api("/api/hr/reviews"), reviewForm);
    setReviewOpen(false);
    enqueueSnackbar("Performance review recorded", { variant: "success" });
    load();
  };

  const empColumns = [
    {
      id: "fullName",
      label: "Employee",
      render: (r) => (
        <Box>
          <Typography variant="subtitle2">{r.fullName}</Typography>
          <Typography variant="caption" color="text.secondary">
            {r.employeeCode || "—"} {r.designation ? `· ${r.designation}` : ""}
          </Typography>
        </Box>
      ),
    },
    { id: "department", label: "Department", render: (r) => <Chip size="small" label={r.department?.replace("_", " ")} /> },
    { id: "employmentType", label: "Type", render: (r) => r.employmentType?.replace("_", " ") },
    { id: "salary", label: "Base Salary", render: (r) => fMoney((r.salary?.baseSalary || 0) + (r.salary?.allowance || 0)) },
    { id: "branch", label: "Branch", render: (r) => r.branch?.name || "HQ / All" },
    { id: "status", label: "Status", render: (r) => <Label color={r.status === "active" ? "success" : "warning"}>{r.status}</Label> },
  ];

  const reviewColumns = [
    { id: "employee", label: "Employee", render: (r) => r.employee?.fullName || "Employee" },
    { id: "period", label: "Period" },
    { id: "rating", label: "Rating", render: (r) => <Rating value={r.rating} readOnly size="small" /> },
    { id: "strengths", label: "Strengths" },
    { id: "goals", label: "Goals" },
  ];

  return (
    <Page title="HR & Employees | Pocket Gym">
      <Container maxWidth="xl">
        <PageHeader
          title="HR & Employee Management"
          subtitle="Employee directory, employment details, holidays, performance reviews and HR payroll analytics"
          actions={
            canManage && (
              <Stack direction="row" spacing={1}>
                {tab === "holidays" && (
                  <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setHolidayOpen(true)}>
                    Add holiday
                  </Button>
                )}
                {tab === "reviews" && (
                  <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={() => setReviewOpen(true)}>
                    Add review
                  </Button>
                )}
                {tab === "employees" && (
                  <Button variant="contained" startIcon={<Iconify icon="eva:plus-fill" />} onClick={openAdd}>
                    Add employee
                  </Button>
                )}
              </Stack>
            )
          }
        />

        {report?.summary && (
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Active employees" value={report.summary.activeEmployees} icon="eva:people-fill" color="primary" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Monthly payroll net" value={fMoney(report.summary.payrollTotalNet)} icon="eva:credit-card-fill" color="success" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard label="Leaves this month" value={report.summary.leavesThisMonth} icon="eva:calendar-fill" color="warning" />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard
                label="Avg performance"
                value={report.summary.avgReviewRating ? `${report.summary.avgReviewRating}/5` : "—"}
                icon="eva:star-fill"
                color="info"
              />
            </Grid>
          </Grid>
        )}

        <Tabs value={tab} onChange={(e, v) => setTab(v)} sx={{ mb: 2 }}>
          <Tab value="employees" label="Employees & Documents" />
          <Tab value="holidays" label="Holidays & Shifts" />
          <Tab value="reviews" label="Performance Reviews" />
          <Tab value="reports" label="HR Reports" />
        </Tabs>

        {tab === "employees" && (
          <EntityTable
            columns={empColumns}
            rows={employees}
            loading={loading}
            searchText={(r) => `${r.fullName} ${r.employeeCode || ""} ${r.department} ${r.designation || ""}`}
            renderActions={
              canManage
                ? (r) => (
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                      <Button
                        size="small"
                        onClick={() => {
                          setActiveEmp(r);
                          setDocForm({ name: "", category: "contract", notes: "" });
                          setDocOpen(true);
                        }}
                      >
                        +Doc ({r.documents?.length || 0})
                      </Button>
                      <Button size="small" onClick={() => openEdit(r)}>
                        Edit
                      </Button>
                      <Button size="small" color="error" onClick={() => setDeleting({ type: "employee", row: r })}>
                        Delete
                      </Button>
                    </Stack>
                  )
                : undefined
            }
          />
        )}

        {tab === "holidays" && (
          <EntityTable
            columns={[
              { id: "date", label: "Date" },
              { id: "name", label: "Holiday" },
              { id: "paid", label: "Paid", render: (r) => <Label color={r.paid ? "success" : "default"}>{r.paid ? "Paid" : "Unpaid"}</Label> },
              { id: "branch", label: "Branch", render: (r) => r.branch?.name || "All branches" },
              { id: "description", label: "Notes" },
            ]}
            rows={holidays}
            loading={loading}
            searchText={(r) => `${r.name} ${r.date}`}
            renderActions={
              canManage
                ? (r) => (
                    <Button size="small" color="error" onClick={() => setDeleting({ type: "holiday", row: r })}>
                      Remove
                    </Button>
                  )
                : undefined
            }
          />
        )}

        {tab === "reviews" && (
          <EntityTable
            columns={reviewColumns}
            rows={reviews}
            loading={loading}
            searchText={(r) => `${r.employee?.fullName || ""} ${r.period} ${r.strengths || ""}`}
            renderActions={
              canManage
                ? (r) => (
                    <Button size="small" color="error" onClick={() => setDeleting({ type: "review", row: r })}>
                      Delete
                    </Button>
                  )
                : undefined
            }
          />
        )}

        {tab === "reports" && report && (
          <Card sx={{ p: 3 }}>
            <Typography variant="h6" sx={{ mb: 2 }}>
              Headcount by Department ({report.month})
            </Typography>
            <Stack spacing={1}>
              {(report.byDepartment || []).map((d) => (
                <Stack key={d.department} direction="row" justifyContent="space-between" sx={{ py: 0.75, borderBottom: "1px dashed", borderColor: "divider" }}>
                  <Typography>{d.department?.replace("_", " ")}</Typography>
                  <Label color="primary">{d.count} staff</Label>
                </Stack>
              ))}
              {!(report.byDepartment || []).length && <Typography color="text.secondary">No employees recorded yet.</Typography>}
            </Stack>
          </Card>
        )}

        <FormDialog open={empOpen} onClose={() => setEmpOpen(false)} title={editing ? "Edit Employee" : "Add Employee"} onSubmit={saveEmployee}>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Full name" value={empForm.fullName} onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })} required />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField fullWidth label="Email" value={empForm.email} onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })} />
              <TextField fullWidth label="Phone" value={empForm.phone} onChange={(e) => setEmpForm({ ...empForm, phone: e.target.value })} />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField select fullWidth label="Department" value={empForm.department} onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })}>
                {DEPARTMENTS.map((d) => (
                  <MenuItem key={d} value={d}>
                    {d.replace("_", " ")}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select fullWidth label="Employment type" value={empForm.employmentType} onChange={(e) => setEmpForm({ ...empForm, employmentType: e.target.value })}>
                {EMP_TYPES.map((t) => (
                  <MenuItem key={t} value={t}>
                    {t.replace("_", " ")}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField fullWidth label="Designation" value={empForm.designation} onChange={(e) => setEmpForm({ ...empForm, designation: e.target.value })} />
              <TextField select fullWidth label="Branch" value={empForm.branch} onChange={(e) => setEmpForm({ ...empForm, branch: e.target.value })}>
                <MenuItem value="">All / HQ</MenuItem>
                {branches.map((b) => (
                  <MenuItem key={b._id} value={b._id}>
                    {b.name}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                fullWidth
                type="number"
                label="Base Salary"
                value={empForm.salary.baseSalary}
                onChange={(e) => setEmpForm({ ...empForm, salary: { ...empForm.salary, baseSalary: e.target.value } })}
              />
              <TextField
                fullWidth
                type="number"
                label="Allowance"
                value={empForm.salary.allowance}
                onChange={(e) => setEmpForm({ ...empForm, salary: { ...empForm.salary, allowance: e.target.value } })}
              />
            </Stack>
            <TextField
              label="Bank Account / UPI"
              value={empForm.salary.bankAccount}
              onChange={(e) => setEmpForm({ ...empForm, salary: { ...empForm.salary, bankAccount: e.target.value } })}
            />
          </Stack>
        </FormDialog>

        <FormDialog open={docOpen} onClose={() => setDocOpen(false)} title={`Add Document: ${activeEmp?.fullName || ""}`} onSubmit={submitDoc} submitLabel="Attach">
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Document title" value={docForm.name} onChange={(e) => setDocForm({ ...docForm, name: e.target.value })} required />
            <TextField label="Category (e.g. contract, id_proof, certification)" value={docForm.category} onChange={(e) => setDocForm({ ...docForm, category: e.target.value })} />
            <TextField multiline minRows={2} label="Reference / Notes" value={docForm.notes} onChange={(e) => setDocForm({ ...docForm, notes: e.target.value })} />
          </Stack>
        </FormDialog>

        <FormDialog open={holidayOpen} onClose={() => setHolidayOpen(false)} title="Add Public / Gym Holiday" onSubmit={saveHoliday} submitLabel="Save Holiday">
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField type="date" label="Date" InputLabelProps={{ shrink: true }} value={holidayForm.date} onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })} required />
            <TextField label="Holiday Name" value={holidayForm.name} onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })} required />
            <TextField label="Notes" value={holidayForm.description} onChange={(e) => setHolidayForm({ ...holidayForm, description: e.target.value })} />
          </Stack>
        </FormDialog>

        <FormDialog open={reviewOpen} onClose={() => setReviewOpen(false)} title="Record Performance Review" onSubmit={saveReview} submitLabel="Save Review">
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField select label="Employee" value={reviewForm.employee} onChange={(e) => setReviewForm({ ...reviewForm, employee: e.target.value })} required>
              {employees.map((e) => (
                <MenuItem key={e._id} value={e._id}>
                  {e.fullName}
                </MenuItem>
              ))}
            </TextField>
            <TextField label="Review Period (e.g. 2026-Q4)" value={reviewForm.period} onChange={(e) => setReviewForm({ ...reviewForm, period: e.target.value })} required />
            <Box>
              <Typography variant="caption" color="text.secondary" display="block">
                Overall Rating
              </Typography>
              <Rating value={reviewForm.rating} onChange={(e, v) => setReviewForm({ ...reviewForm, rating: v || 3 })} />
            </Box>
            <TextField multiline minRows={2} label="Strengths" value={reviewForm.strengths} onChange={(e) => setReviewForm({ ...reviewForm, strengths: e.target.value })} />
            <TextField multiline minRows={2} label="Next Period Goals" value={reviewForm.goals} onChange={(e) => setReviewForm({ ...reviewForm, goals: e.target.value })} />
          </Stack>
        </FormDialog>

        <ConfirmDialog
          open={Boolean(deleting)}
          onClose={() => setDeleting(null)}
          title="Delete Record"
          message="Are you sure you want to remove this record?"
          onConfirm={async () => {
            if (deleting.type === "employee") await Axios.delete(api(`/api/hr/employees/${deleting.row._id}`));
            if (deleting.type === "holiday") await Axios.delete(api(`/api/hr/holidays/${deleting.row._id}`));
            if (deleting.type === "review") await Axios.delete(api(`/api/hr/reviews/${deleting.row._id}`));
            setDeleting(null);
            enqueueSnackbar("Record deleted", { variant: "success" });
            load();
          }}
        />
      </Container>
    </Page>
  );
}
