interface PaginationProps {
  page: number
  totalPages: number
  totalElements: number
  entityLabel: string
  onPageChange: (page: number) => void
}

export function Pagination({
  page,
  totalPages,
  totalElements,
  entityLabel,
  onPageChange,
}: PaginationProps) {
  return (
    <div className="flex items-center justify-between text-sm text-gray-600">
      <span>
        Page {page + 1} of {Math.max(totalPages, 1)} · {totalElements} {entityLabel}
      </span>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(page - 1, 0))}
          disabled={page === 0}
          className="px-3 py-1.5 rounded-md border border-gray-300 disabled:opacity-50"
        >
          Previous
        </button>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page + 1 >= totalPages}
          className="px-3 py-1.5 rounded-md border border-gray-300 disabled:opacity-50"
        >
          Next
        </button>
      </div>
    </div>
  )
}
