/**
 * Sample rows for the /vendors/work-orders/ layout.
 * These are fake. They are not AppFolio properties, jobs, or payments.
 * Each row has one state: Paid, Awaiting payment (job already done),
 * or Overdue (job not finished). Do not combine Overdue with Awaiting payment.
 * Do not replace these with a real report export.
 */
module.exports = [
    {
        property: "100 Sample Street, Example, AZ 85001",
        workOrder: "SAMPLE-1001",
        jobStatus: "Completed",
        payment: "Paid",
        date: "Dec 1, 2026"
    },
    {
        property: "200 Sample Street, Example, AZ 85001",
        workOrder: "SAMPLE-1002",
        jobStatus: "Completed",
        payment: "Awaiting payment",
        date: "Dec 18, 2026"
    },
    {
        property: "300 Sample Street, Example, AZ 85001",
        workOrder: "SAMPLE-1003",
        jobStatus: "Overdue",
        payment: "",
        date: "Nov 2, 2026"
    },
    {
        property: "400 Sample Street, Example, AZ 85001",
        workOrder: "SAMPLE-1004",
        jobStatus: "Completed",
        payment: "Awaiting payment",
        date: "Dec 22, 2026"
    },
    {
        property: "500 Sample Street, Example, AZ 85001",
        workOrder: "SAMPLE-1005",
        jobStatus: "Completed",
        payment: "Paid",
        date: "Nov 14, 2026"
    },
    {
        property: "600 Sample Street, Example, AZ 85001",
        workOrder: "SAMPLE-1006",
        jobStatus: "Overdue",
        payment: "",
        date: "Oct 9, 2026"
    }
]
