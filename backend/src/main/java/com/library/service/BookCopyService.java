package com.library.service;

import com.library.dto.BookCopyDto;
import com.library.entity.Book;
import com.library.entity.BookCopy;
import com.library.entity.BookCopy.CopyStatus;
import com.library.entity.Loan.LoanStatus;
import com.library.exception.BusinessRuleException;
import com.library.exception.DuplicateResourceException;
import com.library.exception.ResourceNotFoundException;
import com.library.repository.BookCopyRepository;
import com.library.repository.BookRepository;
import com.library.repository.LoanRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
public class BookCopyService {

    private static final List<LoanStatus> OPEN_LOAN_STATUSES = List.of(LoanStatus.ACTIVE, LoanStatus.OVERDUE);

    private final BookCopyRepository bookCopyRepository;
    private final BookRepository bookRepository;
    private final LoanRepository loanRepository;

    public BookCopyService(BookCopyRepository bookCopyRepository,
                           BookRepository bookRepository,
                           LoanRepository loanRepository) {
        this.bookCopyRepository = bookCopyRepository;
        this.bookRepository = bookRepository;
        this.loanRepository = loanRepository;
    }

    @Transactional(readOnly = true)
    public List<BookCopyDto> getAll(CopyStatus status, Long bookId) {
        List<BookCopy> copies;
        if (bookId != null && status != null) {
            copies = bookCopyRepository.findByBookBookIdAndCopyStatus(bookId, status);
        } else if (bookId != null) {
            copies = bookCopyRepository.findByBookBookId(bookId);
        } else if (status != null) {
            copies = bookCopyRepository.findByCopyStatus(status);
        } else {
            copies = bookCopyRepository.findAll();
        }
        return copies.stream().map(this::toDto).toList();
    }

    @Transactional(readOnly = true)
    public BookCopyDto getById(Long id) {
        return toDto(findCopyOrThrow(id));
    }

    @Transactional
    public BookCopyDto create(BookCopyDto dto) {
        if (bookCopyRepository.existsByAccessionNumber(dto.getAccessionNumber())) {
            throw new DuplicateResourceException(
                    "Accession number already exists: " + dto.getAccessionNumber());
        }

        Book book = bookRepository.findById(dto.getBookId())
                .orElseThrow(() -> new ResourceNotFoundException("Book not found: " + dto.getBookId()));

        if (dto.getCopyStatus() == CopyStatus.ISSUED) {
            throw new BusinessRuleException(
                    "New copies cannot be created with ISSUED status; issue a loan instead.");
        }

        BookCopy copy = new BookCopy();
        copy.setBook(book);
        copy.setAccessionNumber(dto.getAccessionNumber());
        copy.setShelfLocation(dto.getShelfLocation());
        copy.setCopyStatus(dto.getCopyStatus() != null ? dto.getCopyStatus() : CopyStatus.AVAILABLE);
        copy.setConditionNotes(dto.getConditionNotes());

        return toDto(bookCopyRepository.save(copy));
    }

    @Transactional
    public BookCopyDto update(Long id, BookCopyDto dto) {
        BookCopy existing = findCopyOrThrow(id);

        if (bookCopyRepository.existsByAccessionNumberAndCopyIdNot(dto.getAccessionNumber(), id)) {
            throw new DuplicateResourceException(
                    "Accession number already exists: " + dto.getAccessionNumber());
        }

        if (!existing.getBook().getBookId().equals(dto.getBookId())) {
            Book book = bookRepository.findById(dto.getBookId())
                    .orElseThrow(() -> new ResourceNotFoundException("Book not found: " + dto.getBookId()));
            existing.setBook(book);
        }

        existing.setAccessionNumber(dto.getAccessionNumber());
        existing.setShelfLocation(dto.getShelfLocation());
        if (dto.getCopyStatus() != null) {
            if (existing.getCopyStatus() == CopyStatus.LOANED
                    && dto.getCopyStatus() != CopyStatus.LOANED
                    && loanRepository.existsByCopyCopyIdAndLoanStatusIn(id, OPEN_LOAN_STATUSES)) {
                throw new BusinessRuleException(
                        "Return the active loan before changing copy status: " + existing.getAccessionNumber());
            }
            existing.setCopyStatus(dto.getCopyStatus());
        }
        existing.setConditionNotes(dto.getConditionNotes());

        return toDto(bookCopyRepository.save(existing));
    }

    @Transactional
    public void delete(Long id) {
        BookCopy existing = findCopyOrThrow(id);
        if (loanRepository.existsByCopyCopyIdAndLoanStatusIn(id, OPEN_LOAN_STATUSES)) {
            throw new BusinessRuleException(
                    "Cannot delete copy with an active loan: " + existing.getAccessionNumber());
        }
        if (loanRepository.existsByCopyCopyId(id)) {
            throw new BusinessRuleException(
                    "Cannot delete copy with loan history: " + existing.getAccessionNumber());
        }
        bookCopyRepository.delete(existing);
    }

    private BookCopy findCopyOrThrow(Long id) {
        return bookCopyRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("BookCopy not found: " + id));
    }

    private BookCopyDto toDto(BookCopy copy) {
        BookCopyDto dto = new BookCopyDto();
        dto.setCopyId(copy.getCopyId());
        dto.setBookId(copy.getBook().getBookId());
        dto.setAccessionNumber(copy.getAccessionNumber());
        dto.setShelfLocation(copy.getShelfLocation());
        dto.setCopyStatus(copy.getCopyStatus());
        dto.setConditionNotes(copy.getConditionNotes());
        return dto;
    }
}
