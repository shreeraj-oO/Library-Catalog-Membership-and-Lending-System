// 17:12 - I'm starting guys, wish me luck x_x
package com.library.service;

import com.library.entity.Book;
import com.library.repository.BookRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@Service
public class BookService {

    private final BookRepository bookRepository;

    public BookService(BookRepository bookRepository) {
        this.bookRepository = bookRepository;
    }

    public List<Book> getAll(String q) {
        if (q != null && !q.isBlank()) {
            return bookRepository.findByTitleContainingIgnoreCaseOrAuthorNameContainingIgnoreCase(q, q);
        }
        return bookRepository.findAll();
    }

    public Book getById(Long id) {
        return bookRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Book not found: " + id));
    }

    public Book create(Book book) {
        if (bookRepository.existsByIsbn(book.getIsbn())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ISBN already exists: " + book.getIsbn());
        }
        book.setBookId(null);
        return bookRepository.save(book);
    }

    public Book update(Long id, Book updated) {
        Book existing = getById(id);
        existing.setIsbn(updated.getIsbn());
        existing.setTitle(updated.getTitle());
        existing.setAuthorName(updated.getAuthorName());
        existing.setPublisher(updated.getPublisher());
        existing.setCategory(updated.getCategory());
        existing.setPublicationYear(updated.getPublicationYear());
        return bookRepository.save(existing);
    }

    public void delete(Long id) {
        Book existing = getById(id);
        bookRepository.delete(existing);
    }
}

