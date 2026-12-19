package com.library.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@Entity
@Table(name = "book_copies")
public class BookCopy {

    public enum CopyStatus {
        AVAILABLE,
        DAMAGED,
        LOANED,
        LOST,
        RESERVED,
        MAINTENANCE,
        ISSUED
    }
 
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "copy_id")
    private Long copyId;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "book_id", nullable = false)
    private Book book;

    @NotBlank
    @Size(max = 40)
    @Column(name = "accession_number", nullable = false, unique = true, length = 40)
    private String accessionNumber;

    @NotBlank
    @Size(max = 50)
    @Column(name = "shelf_location", nullable = false, length = 50)
    private String shelfLocation;

    @NotNull
    @Enumerated(EnumType.STRING)
    @Column(name = "copy_status", nullable = false, length = 20)
    private CopyStatus copyStatus = CopyStatus.AVAILABLE;

    @Size(max = 255)
    @Column(name = "condition_notes", length = 255)
    private String conditionNotes;

    public BookCopy() {
    }

    public Long getCopyId() {
        return copyId;
    }

    public void setCopyId(Long copyId) {
        this.copyId = copyId;
    }

    public Book getBook() {
        return book;
    }

    public void setBook(Book book) {
        this.book = book;
    }

    public String getAccessionNumber() {
        return accessionNumber;
    }

    public void setAccessionNumber(String accessionNumber) {
        this.accessionNumber = accessionNumber;
    }

    public String getShelfLocation() {
        return shelfLocation;
    }

    public void setShelfLocation(String shelfLocation) {
        this.shelfLocation = shelfLocation;
    }

    public CopyStatus getCopyStatus() {
        return copyStatus;
    }

    public void setCopyStatus(CopyStatus copyStatus) {
        this.copyStatus = copyStatus;
    }

    public String getConditionNotes() {
        return conditionNotes;
    }

    public void setConditionNotes(String conditionNotes) {
        this.conditionNotes = conditionNotes;
    }
}
