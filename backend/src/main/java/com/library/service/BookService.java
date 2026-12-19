// 17:12 - I'm starting guys, wish me luck x_x
package com.library.service;

import com.library.entity.Book;
import com.library.repository.BookCopyRepository;
import com.library.repository.BookRepository;
import com.library.repository.ReservationRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@Service
public class BookService {

    private final BookRepository bookRepository;
    private final BookCopyRepository bookCopyRepository;
    private final ReservationRepository reservationRepository;

    public BookService(BookRepository bookRepository,
                       BookCopyRepository bookCopyRepository,
                       ReservationRepository reservationRepository) {
        this.bookRepository = bookRepository;
        this.bookCopyRepository = bookCopyRepository;
        this.reservationRepository = reservationRepository;
    }

    @Transactional(readOnly = true)
    public List<Book> getAll(String q, String category) {
        boolean hasQ = q != null && !q.isBlank();
        boolean hasCategory = category != null && !category.isBlank();

        if (hasQ) {
            List<Book> matches = bookRepository.findByTitleContainingIgnoreCaseOrAuthorNameContainingIgnoreCase(q, q);
            if (hasCategory) {
                return matches.stream().filter(b -> b.getCategory().equalsIgnoreCase(category)).toList();
            }
            return matches;
        }
        if (hasCategory) {
            return bookRepository.findByCategoryIgnoreCase(category);
        }
        return bookRepository.findAll();
    }

    @Transactional(readOnly = true)
    public Book getById(Long id) {
        return bookRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Book not found: " + id));
    }

    @Transactional
    public Book create(Book book) {
        if (bookRepository.existsByIsbn(book.getIsbn())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ISBN already exists: " + book.getIsbn());
        }
        book.setBookId(null);
        return bookRepository.save(book);
    }

    @Transactional
    public Book update(Long id, Book updated) {
        Book existing = getById(id);
        if (bookRepository.existsByIsbnAndBookIdNot(updated.getIsbn(), id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ISBN already exists: " + updated.getIsbn());
        }
        existing.setIsbn(updated.getIsbn());
        existing.setTitle(updated.getTitle());
        existing.setAuthorName(updated.getAuthorName());
        existing.setPublisher(updated.getPublisher());
        existing.setCategory(updated.getCategory());
        existing.setPublicationYear(updated.getPublicationYear());
        return bookRepository.save(existing);
    }

    @Transactional
    public void delete(Long id) {
        Book existing = getById(id);
        if (bookCopyRepository.existsByBookBookId(id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Cannot delete book while physical copies exist: " + existing.getTitle());
        }
        if (reservationRepository.existsByBookBookId(id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Cannot delete book while reservations exist: " + existing.getTitle());
        }
        bookRepository.delete(existing);
    }
}

