import PropTypes from "prop-types";
import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Card,
  Checkbox,
  IconButton,
  InputAdornment,
  OutlinedInput,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";
import Iconify from "./Iconify";
import EmptyState from "./EmptyState";

const valueOf = (column, row) => (column.sortValue ? column.sortValue(row) : row[column.id]);

function compare(a, b) {
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "string" && typeof b === "string") return a.localeCompare(b, undefined, { sensitivity: "base" });
  return a < b ? -1 : a > b ? 1 : 0; // eslint-disable-line no-nested-ternary
}

// Searchable, sortable, paginated table with optional selection + bulk delete.
// columns: [{ id, label, render?(row), sortValue?(row), sortable?, align?, width? }]
export default function EntityTable({
  columns,
  rows,
  loading,
  getRowId = (row) => row._id,
  searchText,
  searchPlaceholder = "Search...",
  renderActions,
  onDeleteSelected,
  emptyState,
  defaultOrderBy,
  defaultOrder = "asc",
  minWidth = 720,
}) {
  const [query, setQuery] = useState("");
  const [orderBy, setOrderBy] = useState(defaultOrderBy);
  const [order, setOrder] = useState(defaultOrder);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [selected, setSelected] = useState([]);

  // Forget selections of rows that no longer exist (e.g. after a delete)
  useEffect(() => {
    const ids = new Set(rows.map(getRowId));
    setSelected((current) => current.filter((id) => ids.has(id)));
  }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q && searchText ? rows.filter((row) => searchText(row).toLowerCase().includes(q)) : rows;
    const column = columns.find((c) => c.id === orderBy);
    if (!column) return filtered;
    const sorted = [...filtered].sort((a, b) => compare(valueOf(column, a), valueOf(column, b)));
    return order === "desc" ? sorted.reverse() : sorted;
  }, [rows, query, searchText, columns, orderBy, order]);

  // Keep the current page valid when the result set shrinks
  useEffect(() => {
    const lastPage = Math.max(0, Math.ceil(visible.length / rowsPerPage) - 1);
    if (page > lastPage) setPage(lastPage);
  }, [visible.length, rowsPerPage, page]);

  const pageRows = visible.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);
  const selectable = Boolean(onDeleteSelected);
  const colCount = columns.length + (selectable ? 1 : 0) + (renderActions ? 1 : 0);

  const handleSort = (id) => {
    if (orderBy === id) setOrder(order === "asc" ? "desc" : "asc");
    else {
      setOrderBy(id);
      setOrder("asc");
    }
  };

  const toggle = (id) =>
    setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));

  const allVisibleIds = visible.map(getRowId);
  const allSelected = allVisibleIds.length > 0 && allVisibleIds.every((id) => selected.includes(id));

  let body;
  if (loading) {
    body = [0, 1, 2].map((i) => (
      <TableRow key={`skeleton-${i}`}>
        <TableCell colSpan={colCount}>
          <Skeleton variant="text" height={36} />
        </TableCell>
      </TableRow>
    ));
  } else if (rows.length === 0) {
    body = (
      <TableRow>
        <TableCell colSpan={colCount} sx={{ borderBottom: "none" }}>
          {emptyState || <EmptyState title="Nothing here yet" />}
        </TableCell>
      </TableRow>
    );
  } else if (visible.length === 0) {
    body = (
      <TableRow>
        <TableCell colSpan={colCount} sx={{ borderBottom: "none" }}>
          <EmptyState
            icon="eva:search-outline"
            title="No matches"
            description={`Nothing matches "${query}". Check the spelling or try another search.`}
          />
        </TableCell>
      </TableRow>
    );
  } else {
    body = pageRows.map((row) => {
      const id = getRowId(row);
      const isSelected = selected.includes(id);
      return (
        <TableRow hover key={id} selected={isSelected}>
          {selectable && (
            <TableCell padding="checkbox">
              <Checkbox checked={isSelected} onChange={() => toggle(id)} inputProps={{ "aria-label": "Select row" }} />
            </TableCell>
          )}
          {columns.map((column) => (
            <TableCell key={column.id} align={column.align || "left"} sx={{ width: column.width }}>
              {column.render ? column.render(row) : row[column.id]}
            </TableCell>
          ))}
          {renderActions && (
            <TableCell align="right" sx={{ width: 56 }}>
              {renderActions(row)}
            </TableCell>
          )}
        </TableRow>
      );
    });
  }

  return (
    <Card>
      <Toolbar
        sx={{
          minHeight: 88,
          px: { xs: 2, sm: 3 },
          gap: 2,
          justifyContent: "space-between",
          ...(selected.length > 0 && { bgcolor: "primary.lighter", color: "primary.darker" }),
        }}
      >
        {selected.length > 0 ? (
          <>
            <Typography variant="subtitle1">{selected.length} selected</Typography>
            <Tooltip title="Delete selected">
              <IconButton
                aria-label="Delete selected"
                onClick={async () => {
                  await onDeleteSelected(selected);
                }}
              >
                <Iconify icon="eva:trash-2-fill" />
              </IconButton>
            </Tooltip>
          </>
        ) : (
          searchText && (
            <OutlinedInput
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              placeholder={searchPlaceholder}
              size="small"
              inputProps={{ "aria-label": searchPlaceholder }}
              startAdornment={
                <InputAdornment position="start">
                  <Iconify icon="eva:search-fill" sx={{ color: "text.disabled", width: 20, height: 20 }} />
                </InputAdornment>
              }
              endAdornment={
                query && (
                  <InputAdornment position="end">
                    <IconButton size="small" aria-label="Clear search" onClick={() => setQuery("")}>
                      <Iconify icon="eva:close-fill" width={18} height={18} />
                    </IconButton>
                  </InputAdornment>
                )
              }
              sx={{ width: { xs: "100%", sm: 320 } }}
            />
          )
        )}
      </Toolbar>

      <TableContainer sx={{ overflowX: "auto" }}>
        <Table sx={{ minWidth }}>
          <TableHead>
            <TableRow>
              {selectable && (
                <TableCell padding="checkbox">
                  <Checkbox
                    indeterminate={selected.length > 0 && !allSelected}
                    checked={allSelected}
                    disabled={visible.length === 0}
                    onChange={(e) => setSelected(e.target.checked ? allVisibleIds : [])}
                    inputProps={{ "aria-label": "Select all" }}
                  />
                </TableCell>
              )}
              {columns.map((column) => (
                <TableCell
                  key={column.id}
                  align={column.align || "left"}
                  sortDirection={orderBy === column.id ? order : false}
                  sx={{ whiteSpace: "nowrap" }}
                >
                  {column.sortable === false ? (
                    column.label
                  ) : (
                    <TableSortLabel
                      active={orderBy === column.id}
                      direction={orderBy === column.id ? order : "asc"}
                      onClick={() => handleSort(column.id)}
                    >
                      {column.label}
                    </TableSortLabel>
                  )}
                </TableCell>
              ))}
              {renderActions && <TableCell />}
            </TableRow>
          </TableHead>
          <TableBody>{body}</TableBody>
        </Table>
      </TableContainer>

      {visible.length > 0 && (
        <Box sx={{ borderTop: (theme) => `1px solid ${theme.palette.divider}` }}>
          <TablePagination
            component="div"
            rowsPerPageOptions={[10, 25, 50]}
            count={visible.length}
            rowsPerPage={rowsPerPage}
            page={page}
            onPageChange={(e, p) => setPage(p)}
            onRowsPerPageChange={(e) => {
              setRowsPerPage(parseInt(e.target.value, 10));
              setPage(0);
            }}
          />
        </Box>
      )}
    </Card>
  );
}

EntityTable.propTypes = {
  columns: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      label: PropTypes.node,
      render: PropTypes.func,
      sortValue: PropTypes.func,
      sortable: PropTypes.bool,
      align: PropTypes.oneOf(["left", "right", "center"]),
      width: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
    })
  ).isRequired,
  rows: PropTypes.array.isRequired,
  loading: PropTypes.bool,
  getRowId: PropTypes.func,
  searchText: PropTypes.func,
  searchPlaceholder: PropTypes.string,
  renderActions: PropTypes.func,
  onDeleteSelected: PropTypes.func,
  emptyState: PropTypes.node,
  defaultOrderBy: PropTypes.string,
  defaultOrder: PropTypes.oneOf(["asc", "desc"]),
  minWidth: PropTypes.number,
};
